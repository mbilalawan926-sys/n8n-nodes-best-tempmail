import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class BestTempMailApi implements ICredentialType {
	name = 'bestTempMailApi';

	displayName = 'Best Temp Mail API';

	icon: Icon = { light: 'file:bestTempMail.svg', dark: 'file:bestTempMail.svg' };

	documentationUrl = 'https://best-tempmail.com/api#auth';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'btm_sk_live_...',
			description:
				'Starts with btm_sk_live_. Get one at https://best-tempmail.com/api/pricing, or find yours at https://best-tempmail.com/api/manage',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.best-tempmail.com/v1',
			url: '/usage',
			method: 'GET',
		},
	};
}
