import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';

import { nodeProperties } from './properties';

const BASE_URL = 'https://api.best-tempmail.com/v1';

/* The API holds one wait request open for at most 55 seconds. Longer waits are
 * built from several of these, so the user can ask for minutes. */
const SERVER_WAIT_MAX_SECONDS = 55;

type RequestContext = IExecuteFunctions | ILoadOptionsFunctions;

interface RequestExtras {
	qs?: IDataObject;
	body?: IDataObject;
	timeoutMs?: number;
	binary?: boolean;
}

interface ApiErrorBody {
	error?: string;
	hint?: string | null;
	upgrade?: string;
	suggestion?: string;
	allowed_domains?: string[];
	request_id?: string;
}

function readErrorBody(error: unknown): { status?: number; body?: ApiErrorBody } {
	const e = error as {
		httpCode?: string;
		response?: { status?: number; statusCode?: number; data?: unknown; body?: unknown };
		cause?: { response?: { status?: number; data?: unknown } };
	};
	const response = e.response ?? e.cause?.response;
	const status =
		(response as { status?: number })?.status ??
		(response as { statusCode?: number })?.statusCode ??
		(e.httpCode ? Number(e.httpCode) : undefined);
	let raw = (response as { data?: unknown })?.data ?? (response as { body?: unknown })?.body;
	if (raw && typeof raw === 'object' && !(raw as Buffer).byteLength) {
		return { status, body: raw as ApiErrorBody };
	}
	if (raw && (raw as Buffer).byteLength !== undefined) {
		raw = Buffer.from(raw as ArrayBuffer).toString('utf8');
	}
	if (typeof raw === 'string') {
		try {
			return { status, body: JSON.parse(raw) as ApiErrorBody };
		} catch {
			return { status };
		}
	}
	return { status };
}

/* Turns an API error into one an n8n user can act on: the API's own sentence,
 * then its hint, the upgrade link or the suggested address, and the request id
 * support will ask for. */
function toNodeError(ctx: RequestContext, error: unknown, itemIndex?: number): NodeApiError {
	const { status, body } = readErrorBody(error);
	const details: string[] = [];
	if (body?.hint) details.push(body.hint);
	if (body?.suggestion) details.push(`Try this address instead: ${body.suggestion}`);
	if (body?.allowed_domains?.length) {
		details.push(`Domains you can use: ${body.allowed_domains.join(', ')}`);
	}
	if (status === 402 && body?.upgrade) details.push(`Upgrade: ${body.upgrade}`);
	if (status === 429 && !body?.hint) {
		details.push('You have hit a rate limit. Wait a little and run the workflow again.');
	}
	if (status === 401 && !body?.hint) {
		details.push('Check the API key in your Best Temp Mail credential.');
	}
	if (body?.request_id) details.push(`Request id: ${body.request_id}`);

	/* httpRequestWithAuthentication already wraps failures in a NodeApiError,
	 * and wrapping one again hands back the original untouched. So the API's
	 * own wording is written onto that error rather than passed as options. */
	if (error instanceof NodeApiError) {
		if (body?.error) error.message = body.error;
		if (details.length) error.description = details.join(' ');
		if (status && !error.httpCode) error.httpCode = String(status);
		if (itemIndex !== undefined) error.context.itemIndex = itemIndex;
		return error;
	}

	return new NodeApiError(ctx.getNode(), error as JsonObject, {
		message: body?.error ?? (error as Error).message,
		description: details.join(' ') || undefined,
		httpCode: status ? String(status) : undefined,
		itemIndex,
	});
}

async function apiRequest(
	ctx: RequestContext,
	useKey: boolean,
	method: IHttpRequestMethods,
	path: string,
	extras: RequestExtras = {},
): Promise<unknown> {
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}${path}`,
		qs: extras.qs,
		body: extras.body,
		json: !extras.binary,
		timeout: extras.timeoutMs ?? 30000,
		headers: { 'User-Agent': 'n8n-nodes-best-tempmail' },
	};
	if (extras.binary) {
		options.encoding = 'arraybuffer';
		options.returnFullResponse = true;
	}
	if (useKey) {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'bestTempMailApi', options);
	}
	return await ctx.helpers.httpRequest(options);
}

function inboxPath(address: string): string {
	return `/inboxes/${encodeURIComponent(address.trim().toLowerCase())}`;
}

function messagePath(address: string, id: string): string {
	return `${inboxPath(address)}/messages/${encodeURIComponent(id.trim())}`;
}

function cleanFilter(filters: IDataObject): IDataObject {
	const qs: IDataObject = {};
	for (const name of ['from', 'subject', 'q']) {
		const value = filters[name];
		if (typeof value === 'string' && value.trim()) qs[name] = value.trim();
	}
	for (const name of ['since', 'until']) {
		const value = filters[name];
		if (typeof value === 'string' && value.trim()) qs[name] = new Date(value).toISOString();
	}
	if (filters.hasAttachments === 'yes') qs.has_attachments = 'true';
	if (filters.hasAttachments === 'no') qs.has_attachments = 'false';
	return qs;
}

function filenameFrom(disposition: unknown, fallback: string): string {
	if (typeof disposition !== 'string') return fallback;
	const match = /filename="?([^";]+)"?/i.exec(disposition);
	return match ? match[1] : fallback;
}

export class BestTempMail implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Best Temp Mail',
		name: 'bestTempMail',
		icon: { light: 'file:bestTempMail.svg', dark: 'file:bestTempMail.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create disposable inboxes, wait for email, and read verification codes and links',
		defaults: {
			name: 'Best Temp Mail',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'bestTempMailApi',
				required: true,
				displayOptions: {
					show: {
						authentication: ['apiKey'],
					},
				},
			},
		],
		properties: nodeProperties,
	};

	methods = {
		loadOptions: {
			async getDomains(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const auth = this.getCurrentNodeParameter('authentication') as string;
				let response: { domains?: string[] };
				try {
					response = (await apiRequest(this, auth === 'apiKey', 'GET', '/domains')) as {
						domains?: string[];
					};
				} catch (error) {
					throw toNodeError(this, error);
				}
				const options: INodePropertyOptions[] = [
					{ name: 'Any (Picked for Me)', value: '' },
				];
				for (const domain of response.domains ?? []) {
					options.push({ name: domain, value: domain });
				}
				return options;
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const auth = this.getNodeParameter('authentication', i) as string;
				const useKey = auth === 'apiKey';
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				const call = async (
					method: IHttpRequestMethods,
					path: string,
					extras?: RequestExtras,
				): Promise<unknown> => {
					try {
						return await apiRequest(this, useKey, method, path, extras);
					} catch (error) {
						throw toNodeError(this, error, i);
					}
				};

				const push = (json: IDataObject) => {
					returnData.push({ json, pairedItem: { item: i } });
				};

				if (resource === 'inbox') {
					if (operation === 'create') {
						const options = this.getNodeParameter('options', i, {}) as IDataObject;
						const body: IDataObject = {};
						if (typeof options.username === 'string' && options.username.trim()) {
							body.username = options.username.trim();
						}
						if (typeof options.domain === 'string' && options.domain.trim()) {
							body.domain = options.domain.trim();
						}
						if (typeof options.lifetimeMinutes === 'number' && options.lifetimeMinutes > 0) {
							body.lifetime_minutes = options.lifetimeMinutes;
						}
						push((await call('POST', '/inboxes', { body })) as IDataObject);
						continue;
					}

					const address = this.getNodeParameter('address', i) as string;

					if (operation === 'get') {
						push((await call('GET', inboxPath(address))) as IDataObject);
						continue;
					}

					if (operation === 'delete') {
						push((await call('DELETE', inboxPath(address))) as IDataObject);
						continue;
					}

					if (operation === 'waitForMessage') {
						push(await waitForMessage.call(this, i, address, call));
						continue;
					}
				}

				if (resource === 'message') {
					const address = this.getNodeParameter('address', i) as string;

					if (operation === 'getAll') {
						const limit = this.getNodeParameter('limit', i, 50) as number;
						const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
						const split = this.getNodeParameter('splitIntoItems', i, true) as boolean;
						const response = (await call('GET', `${inboxPath(address)}/messages`, {
							qs: { ...cleanFilter(filters), limit },
						})) as IDataObject & { messages?: IDataObject[] };
						if (split) {
							for (const message of response.messages ?? []) {
								push({ address: response.address, ...message });
							}
						} else {
							push(response);
						}
						continue;
					}

					const messageId = this.getNodeParameter('messageId', i) as string;

					if (operation === 'get') {
						const response = (await call('GET', messagePath(address, messageId))) as {
							message?: IDataObject;
						};
						push({ address, ...(response.message ?? (response as IDataObject)) });
						continue;
					}

					if (operation === 'getOtp') {
						push({
							address,
							...((await call('GET', `${messagePath(address, messageId)}/otp`)) as IDataObject),
						});
						continue;
					}

					if (operation === 'getLinks') {
						push({
							address,
							...((await call('GET', `${messagePath(address, messageId)}/links`)) as IDataObject),
						});
						continue;
					}

					if (operation === 'getAttachment') {
						const index = this.getNodeParameter('attachmentIndex', i, 0) as number;
						const property = this.getNodeParameter('binaryPropertyName', i, 'data') as string;
						const response = (await call(
							'GET',
							`${messagePath(address, messageId)}/attachments/${index}`,
							{ binary: true, timeoutMs: 120000 },
						)) as { body: ArrayBuffer; headers: IDataObject };
						const filename = filenameFrom(
							response.headers['content-disposition'],
							`attachment-${index}`,
						);
						const mime =
							(response.headers['content-type'] as string | undefined) ??
							'application/octet-stream';
						const binary = await this.helpers.prepareBinaryData(
							Buffer.from(response.body),
							filename,
							mime,
						);
						returnData.push({
							json: { address, message_id: messageId, index, filename, mime_type: mime },
							binary: { [property]: binary },
							pairedItem: { item: i },
						});
						continue;
					}
				}

				if (resource === 'domain' && operation === 'getAll') {
					push((await call('GET', '/domains')) as IDataObject);
					continue;
				}

				if (resource === 'account' && operation === 'getUsage') {
					push((await call('GET', '/usage')) as IDataObject);
					continue;
				}

				throw new NodeOperationError(
					this.getNode(),
					`The operation "${operation}" is not known for "${resource}".`,
					{ itemIndex: i },
				);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: (error as Error).message,
							details: (error as NodeApiError).description ?? undefined,
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

/* ----------------------------------------------------------------------------
 * Wait for a message
 *
 * The obvious build, one call to /wait, has a blind spot that matters in n8n
 * more than anywhere else. /wait only returns mail that arrives AFTER the call
 * starts. In a workflow the signup step runs first, and the email is often
 * already sitting in the inbox by the time this node runs, so a plain /wait
 * would sit there until it timed out and report that nothing came.
 *
 * So the message list, with the user's filters applied by the server, is the
 * source of truth. /wait is only used as an efficient sleep that ends the
 * moment new mail lands, after which the list is checked again. Mail that
 * arrives in the instant between the two calls is still found on the next
 * check, at most one wait later.
 * --------------------------------------------------------------------------*/
async function waitForMessage(
	this: IExecuteFunctions,
	i: number,
	address: string,
	call: (method: IHttpRequestMethods, path: string, extras?: RequestExtras) => Promise<unknown>,
): Promise<IDataObject> {
	const timeoutSeconds = this.getNodeParameter('timeoutSeconds', i, 120) as number;
	const filters = this.getNodeParameter('waitFilters', i, {}) as IDataObject;
	const options = this.getNodeParameter('waitOptions', i, {}) as IDataObject;
	const ignoreExisting = options.ignoreExisting === true;
	const fetchFull = options.fetchFullMessage !== false;
	const onTimeout = (options.onTimeout as string | undefined) ?? 'error';

	if (!timeoutSeconds || timeoutSeconds < 1) {
		throw new NodeOperationError(this.getNode(), 'Timeout must be at least 1 second.', {
			itemIndex: i,
		});
	}

	const listQs = { ...cleanFilter(filters), limit: 50 };
	const listPath = `${inboxPath(address)}/messages`;
	const started = Date.now();
	const deadline = started + timeoutSeconds * 1000;

	const seen = new Set<string>();
	if (ignoreExisting) {
		const first = (await call('GET', listPath, { qs: listQs })) as { messages?: IDataObject[] };
		for (const m of first.messages ?? []) seen.add(String(m.id));
	}

	let found: IDataObject | undefined;
	let checkedOnce = false;

	while (!found) {
		if (checkedOnce || !ignoreExisting) {
			const list = (await call('GET', listPath, { qs: listQs })) as { messages?: IDataObject[] };
			found = (list.messages ?? []).find((m) => !seen.has(String(m.id)));
			if (found) break;
		}
		checkedOnce = true;

		const remaining = Math.floor((deadline - Date.now()) / 1000);
		if (remaining < 1) break;
		const waitFor = Math.min(SERVER_WAIT_MAX_SECONDS, remaining);

		try {
			await call('GET', `${inboxPath(address)}/wait`, {
				qs: { timeout: waitFor },
				timeoutMs: (waitFor + 20) * 1000,
			});
		} catch (error) {
			// Too many waits open at once on this key: back off and keep going
			// rather than failing a long wait over a short squeeze.
			if ((error as NodeApiError).httpCode === '429' && Date.now() + 5000 < deadline) {
				await sleep(5000);
				continue;
			}
			throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
		}
	}

	const waited = Math.round((Date.now() - started) / 1000);

	if (!found) {
		if (onTimeout === 'output') {
			return { address, message: null, timed_out: true, waited_seconds: waited };
		}
		throw new NodeOperationError(
			this.getNode(),
			`No matching email arrived at ${address} within ${timeoutSeconds} seconds.`,
			{
				itemIndex: i,
				description:
					'Raise the timeout, loosen the From or Subject filter, or set "If Nothing Arrives" to output an empty result so the workflow can branch on it.',
			},
		);
	}

	if (!fetchFull) {
		return { address, timed_out: false, waited_seconds: waited, ...found };
	}
	const full = (await call('GET', messagePath(address, String(found.id)))) as {
		message?: IDataObject;
	};
	return {
		address,
		timed_out: false,
		waited_seconds: waited,
		...(full.message ?? found),
	};
}
