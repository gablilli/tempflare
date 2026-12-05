# tempmail

Private disposable-mail service on Cloudflare Workers. Catch-all Email Routing → Worker → D1, with a built-in web UI to generate random addresses on your own domains and read the inbox.

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gablilli/tempflare)

## Features

- Random address generator for any of your domains
- Inbox UI served by the worker itself, auto-refresh, search, delete
- HTML mails rendered in a sandboxed iframe, remote images blocked by default
- Password protected (HTTP Basic Auth), no password = no access
- Auto cleanup via cron (default: 7 days)
- D1 table is created automatically on first request

## Setup

### One-click

1. Hit the deploy button above. It provisions the D1 database and asks for `ADMIN_PASSWORD`.
2. Edit `DOMAINS` in `wrangler.toml` (comma separated) and redeploy.
3. Enable the catch-all for each domain (see below).

### Manual

```bash
npm install
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy
```

Wrangler creates the D1 database automatically on first deploy.

### Email Routing (per domain)

Go to Dashboard, your domain, **Email**, **Email Routing**, enable it, **Routing rules**, **Catch-all address**, action **Send to a Worker**, pick `tempmail` and then save.

Specific rules (real addresses) take priority over the catch-all, so existing mailboxes keep working.

## Config

| name | where | default | description |
|---|---|---|---|
| `DOMAINS` | `wrangler.toml` | `example.com,example.org` | domains offered by the mail generator |
| `RETENTION_DAYS` | `wrangler.toml` | `7` | days before mails are deleted |
| `ADMIN_PASSWORD` | secret | none | UI password (any username works) |

Local dev: copy `.dev.vars.example` to `.dev.vars`, set a password, run `npm run dev`.

## API

All endpoints require Basic Auth.

| method | path | description |
|---|---|---|
| GET | `/api/config` | list of domains |
| GET | `/api/emails?to=&q=` | list mails (filter by address / search) |
| GET | `/api/emails/:id` | full mail, marks as read |
| DELETE | `/api/emails/:id` | delete one mail |
| DELETE | `/api/emails?to=` | delete all mails (or only for one address) |

## Limits

- Mails over 5 MB are rejected
- Attachments are counted but not stored (R2 would be the natural next step)
- D1 and Email Routing free-tier limits apply
