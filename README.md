# n8n-nodes-best-tempmail

An [n8n](https://n8n.io) community node for [Best Temp Mail](https://best-tempmail.com/api). It creates
disposable inboxes, waits for email to arrive, and reads verification codes and links out of it.

Use it to test a signup or password reset flow end to end, to receive a one-time code inside an
automation, or anywhere a workflow needs a real address that can receive mail.

- [Installation](#installation)
- [Credentials](#credentials)
- [Operations](#operations)
- [Example: test a signup flow](#example-test-a-signup-flow)
- [Plans and limits](#plans-and-limits)
- [Compatibility](#compatibility)

## Installation

In n8n, open **Settings > Community Nodes > Install**, enter `n8n-nodes-best-tempmail`, and confirm.
See the [n8n guide to community nodes](https://docs.n8n.io/integrations/community-nodes/installation/)
for self-hosted setups.

## Credentials

1. Get an API key from [best-tempmail.com/api/pricing](https://best-tempmail.com/api/pricing). Keys start
   with `btm_sk_live_`. If you already have one, it is shown at
   [best-tempmail.com/api/manage](https://best-tempmail.com/api/manage).
2. In n8n, create a **Best Temp Mail API** credential and paste the key. n8n checks it straight away.

The key is sent in the `x-api-key` header and nowhere else.

**No key?** Set the node's **Authentication** to **None (Free Tier)** to try it. The free tier allows
3 new inboxes a day, counted per IP address. On n8n Cloud many users share the same outgoing IP, so
the free allowance may already be used up there; use a key on n8n Cloud.

## Operations

**Inbox**

| Operation | What it does |
|---|---|
| Create | Creates an inbox. Optional username, domain (picked from a list) and lifetime. Outputs `address` and `expires_at`. |
| Wait for Message | Waits until an email arrives, then outputs it. See below. |
| Get | Gets an inbox and when it expires. |
| Delete | Deletes an inbox and its mail now, before it expires. |

**Message**

| Operation | What it does |
|---|---|
| Get Many | Lists messages, newest first, one item each. Filter by sender, subject, text, date range or attachments. |
| Get | One full message: text, HTML and the attachment list. |
| Get Verification Code | Pulls the one-time code out of a message. Outputs `code`, `confidence` and the other `candidates`. Paid plans. |
| Get Links | Lists the links in a message and picks the one to click (`action_url`), such as a confirm or reset link. Paid plans. |
| Download Attachment | Downloads one attachment as a binary file. Pro plan. |

**Domain**: Get Many lists the domains you can create inboxes on, including your own custom domains.

**Account**: Get Usage shows your plan and how much of your quota is used.

### How Wait for Message behaves

By default it returns the newest matching email **already in the inbox**, and only waits if there is
none yet. This matters in n8n: the step that triggers the email (a signup request, say) runs before
this one, so the email has often arrived by the time this step starts. A wait that only looked for
new mail would miss it and time out.

- **Only Match**: narrow it to an email whose sender or subject contains some text, such as
  `github.com` or `verify`. Other mail is ignored and the wait continues.
- **Timeout**: up to an hour. Waits longer than a minute are handled for you.
- **Ignore Mail Already in Inbox**: turn on to wait only for mail that arrives after this step
  starts, for example when the same inbox receives a second email later in the workflow.
- **If Nothing Arrives**: stop with an error (default), or output `timed_out: true` so an IF node can
  branch on it.
- **Output Full Message**: on by default. Turn off to output only the sender, subject and ID.

## Example: test a signup flow

1. **Best Temp Mail**: Inbox > Create.
2. **HTTP Request**: post to your app's signup endpoint with the email set to `{{ $json.address }}`.
3. **Best Temp Mail**: Inbox > Wait for Message, address `{{ $('Best Temp Mail').item.json.address }}`,
   Only Match > Subject Contains `verify`.
4. **Best Temp Mail**: Message > Get Verification Code, message ID `{{ $json.id }}`.
5. **HTTP Request**: submit `{{ $json.code }}` to your app's verify endpoint.

Use Message > Get Links instead of step 4 when the email holds a confirmation link rather than a
code: the link is in `action_url`.

## Plans and limits

| | Free (no key) | Paid |
|---|---|---|
| New inboxes | 3 a day per IP | By plan |
| Wait, list, read messages | Yes | Yes |
| Verification code and link extraction | No | Yes |
| Attachment download | No | Pro |
| Custom domains | No | Yes |

When a feature needs a higher plan the node says so, with the upgrade link. Current plans:
[best-tempmail.com/api/pricing](https://best-tempmail.com/api/pricing).

## Compatibility

Built with the n8n node CLI against n8n 2.x. No runtime dependencies.

## Resources

- [API documentation](https://best-tempmail.com/api)
- [API status](https://stats.uptimerobot.com/13CEGddL8M)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- Support: support@best-tempmail.com

## License

[MIT](LICENSE.md)
