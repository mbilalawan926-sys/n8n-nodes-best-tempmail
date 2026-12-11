import type { INodeProperties } from 'n8n-workflow';

const addressField = (resource: string, operations: string[]): INodeProperties => ({
	displayName: 'Inbox Address',
	name: 'address',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. k7rq2x@dextde.site',
	description:
		'The full email address of the inbox, for example the address output by an earlier Create step',
	displayOptions: { show: { resource: [resource], operation: operations } },
});

export const nodeProperties: INodeProperties[] = [
	{
		displayName: 'Authentication',
		name: 'authentication',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'API Key',
				value: 'apiKey',
				description: 'Use your Best Temp Mail API key',
			},
			{
				name: 'None (Free Tier)',
				value: 'none',
				description:
					'No key. 3 new inboxes a day, counted per IP address. On n8n Cloud that IP is shared with other users, so use a key there.',
			},
		],
		default: 'apiKey',
	},
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'Domain', value: 'domain' },
			{ name: 'Inbox', value: 'inbox' },
			{ name: 'Message', value: 'message' },
		],
		default: 'inbox',
	},

	/* ------------------------------------------------------------- operations */
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['inbox'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a new disposable inbox',
				action: 'Create an inbox',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete an inbox and its mail now, before it expires',
				action: 'Delete an inbox',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get an inbox and when it expires',
				action: 'Get an inbox',
			},
			{
				name: 'Wait for Message',
				value: 'waitForMessage',
				description: 'Wait until an email arrives, then output it',
				action: 'Wait for a message',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		options: [
			{
				name: 'Download Attachment',
				value: 'getAttachment',
				description: 'Download one attachment as a file (Pro plan)',
				action: 'Download an attachment',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get one full message, including text and HTML',
				action: 'Get a message',
			},
			{
				name: 'Get Links',
				value: 'getLinks',
				description:
					'Find the link to click, such as a confirm or reset link (paid plans)',
				action: 'Get links from a message',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the messages in an inbox, with optional filters',
				action: 'Get many messages',
			},
			{
				name: 'Get Verification Code',
				value: 'getOtp',
				description: 'Pull the one-time code out of a message (paid plans)',
				action: 'Get the verification code from a message',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['domain'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the domains you can create inboxes on',
				action: 'Get many domains',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get Usage',
				value: 'getUsage',
				description: 'See your plan and how much of your quota is used',
				action: 'Get usage',
			},
		],
		default: 'getUsage',
	},

	/* ------------------------------------------------------------ inbox create */
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['inbox'], operation: ['create'] } },
		options: [
			{
				displayName: 'Domain Name or ID',
				name: 'domain',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getDomains' },
				default: '',
				description:
					'Domain for the address. Leave empty to have one picked. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Lifetime (Minutes)',
				name: 'lifetimeMinutes',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 60,
				description:
					'How long the inbox lives. The maximum depends on your plan; the API says so if you ask for too much.',
			},
			{
				displayName: 'Username',
				name: 'username',
				type: 'string',
				default: '',
				placeholder: 'e.g. signup-test-42',
				description:
					'The part before the @. Leave empty for a random one. If it is taken, the error suggests a free one.',
			},
		],
	},

	/* -------------------------------------------------------- address (shared) */
	addressField('inbox', ['get', 'delete', 'waitForMessage']),
	addressField('message', ['getAll', 'get', 'getOtp', 'getLinks', 'getAttachment']),

	/* ---------------------------------------------------------- inbox: wait */
	{
		displayName: 'Timeout (Seconds)',
		name: 'timeoutSeconds',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 3600 },
		default: 120,
		description: 'How long to wait for a matching email before giving up',
		displayOptions: { show: { resource: ['inbox'], operation: ['waitForMessage'] } },
	},
	{
		displayName: 'Only Match',
		name: 'waitFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['inbox'], operation: ['waitForMessage'] } },
		options: [
			{
				displayName: 'From Contains',
				name: 'from',
				type: 'string',
				default: '',
				placeholder: 'e.g. github.com',
				description: 'Only an email whose sender contains this text (not case sensitive)',
			},
			{
				displayName: 'Subject Contains',
				name: 'subject',
				type: 'string',
				default: '',
				placeholder: 'e.g. verify',
				description: 'Only an email whose subject contains this text (not case sensitive)',
			},
		],
	},
	{
		displayName: 'Options',
		name: 'waitOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['inbox'], operation: ['waitForMessage'] } },
		options: [
			{
				displayName: 'Ignore Mail Already in Inbox',
				name: 'ignoreExisting',
				type: 'boolean',
				default: false,
				description:
					'Whether to wait only for mail that arrives after this step starts. Leave off for the usual case, where the email may already have arrived by the time this step runs.',
			},
			{
				displayName: 'If Nothing Arrives',
				name: 'onTimeout',
				type: 'options',
				options: [
					{ name: 'Stop With an Error', value: 'error' },
					{
						name: 'Output an Empty Result',
						value: 'output',
						description: 'Outputs timed_out: true, so an IF node can branch on it',
					},
				],
				default: 'error',
			},
			{
				displayName: 'Output Full Message',
				name: 'fetchFullMessage',
				type: 'boolean',
				default: true,
				description:
					'Whether to output the text, HTML and attachment list too, rather than only the sender, subject and ID',
			},
		],
	},

	/* --------------------------------------------------------- message: list */
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 200 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['message'], operation: ['getAll'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['message'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'From Contains',
				name: 'from',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Has Attachments',
				name: 'hasAttachments',
				type: 'options',
				options: [
					{ name: 'Any', value: 'any' },
					{ name: 'Yes', value: 'yes' },
					{ name: 'No', value: 'no' },
				],
				default: 'any',
			},
			{
				displayName: 'Received After',
				name: 'since',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Received Before',
				name: 'until',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Search Text',
				name: 'q',
				type: 'string',
				default: '',
				description: 'Text to look for in the sender, subject and body',
			},
			{
				displayName: 'Subject Contains',
				name: 'subject',
				type: 'string',
				default: '',
			},
		],
	},
	{
		displayName: 'Split Into Items',
		name: 'splitIntoItems',
		type: 'boolean',
		default: true,
		description: 'Whether to output each message as its own item rather than one list',
		displayOptions: { show: { resource: ['message'], operation: ['getAll'] } },
	},

	/* -------------------------------------------------- message: single ones */
	{
		displayName: 'Message ID',
		name: 'messageId',
		type: 'string',
		required: true,
		default: '',
		description: 'Which message, for example the ID output by an earlier Wait for Message or Get Many step',
		displayOptions: {
			show: { resource: ['message'], operation: ['get', 'getOtp', 'getLinks', 'getAttachment'] },
		},
	},
	{
		displayName: 'Attachment Index',
		name: 'attachmentIndex',
		type: 'number',
		typeOptions: { minValue: 0, maxValue: 50 },
		default: 0,
		description: 'Which attachment to download. 0 is the first one in the message.',
		displayOptions: { show: { resource: ['message'], operation: ['getAttachment'] } },
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		hint: 'The name of the output binary field to put the file in',
		displayOptions: { show: { resource: ['message'], operation: ['getAttachment'] } },
	},
];
