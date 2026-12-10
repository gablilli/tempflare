# tempmail

Private disposable-mail service on Cloudflare Workers. Catch-all Email Routing → Worker → D1, with a built-in web UI, a REST API and an MCP server, so people and AI agents can create addresses on your own domains and read the inbox.

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gablilli/tempflare)

## Features

- Create addresses on any of your domains: random or custom, with an optional expiry
- Inbox UI served by the worker itself, auto-refresh, search, delete
- Verification codes and links are extracted from mails and shown at the top of the message
- REST API with long-polling (`/api/wait`) to block until the next mail arrives
- MCP server (`/mcp`) so Claude and other agents can create an address, wait for a mail and read the code
- HTML mails rendered in a sandboxed iframe, remote images blocked by default
- Password / API key protected, no secret = no access
- Optional strict mode: only accept mail for addresses you created
- Auto cleanup via cron (default: 7 days, plus expired addresses)
- D1 tables are created automatically on first request

## Setup

### One-click

1. Hit the deploy button above. It provisions the D1 database and asks for `ADMIN_PASSWORD`.
2. Edit `DOMAINS` in `wrangler.toml` (comma separated) and redeploy.
3. Enable the catch-all for each domain (see below).
4. Optional: `npx wrangler secret put API_KEY` to get a token for the API and MCP.

### Manual

```bash
npm install
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put API_KEY      # optional
npx wrangler deploy
```

Wrangler creates the D1 database automatically on first deploy.

### Email Routing (per domain)

Go to Dashboard, your domain, **Email**, **Email Routing**, enable it, **Routing rules**, **Catch-all address**, action **Send to a Worker**, pick `tempmail` and then save.

Specific rules (real addresses) take priority over the catch-all, so existing mailboxes keep working.

## Config

| name | where | default | description |
|---|---|---|---|
| `DOMAINS` | `wrangler.toml` | `example.com,example.org` | domains offered for new addresses |
| `RETENTION_DAYS` | `wrangler.toml` | `7` | days before mails are deleted |
| `STRICT` | `wrangler.toml` | `false` | `true` rejects mail to addresses not created via UI/API/MCP |
| `ADMIN_PASSWORD` | secret | none | UI password (any username works), also accepted by the API |
| `API_KEY` | secret | none | optional token for API and MCP |

At least one of `ADMIN_PASSWORD` or `API_KEY` must be set.

Local dev: copy `.dev.vars.example` to `.dev.vars`, set the values, run `npm run dev`.

## Authentication

| client | how |
|---|---|
| browser UI | HTTP Basic, any username, password = `ADMIN_PASSWORD` |
| API / scripts | `Authorization: Bearer <key>` or `X-API-Key: <key>` (`API_KEY` or `ADMIN_PASSWORD`) |
| MCP | same headers, or `/mcp?key=<key>` for clients that can't set headers (the key can end up in logs) |

## API

All endpoints require authentication. Responses are JSON, errors look like `{"error": "..."}`.

| method | path | description |
|---|---|---|
| GET | `/api/config` | domains and strict mode |
| POST | `/api/addresses` | create an address, body `{local?, domain?, label?, ttl_minutes?}`, returns 201 (409 if taken) |
| GET | `/api/addresses` | list addresses with mail and unread counts |
| DELETE | `/api/addresses/:addr` | delete an address and its mails |
| GET | `/api/emails` | list mails, filters: `to`, `q`, `from`, `subject`, `since` (ms), `unread=1`, `limit` (max 200) |
| GET | `/api/emails/:id` | full mail, marks as read (`?mark_read=0` to skip) |
| GET | `/api/emails/:id/extract` | `{codes, links}` found in the mail |
| DELETE | `/api/emails/:id` | delete one mail |
| DELETE | `/api/emails?to=` | delete all mails (or only for one address) |
| GET | `/api/wait?to=&from=&subject=&timeout=` | wait up to 25 s for the next unread mail, returns it with `codes` and `links`, or `{"received": false}` |

Example:

```bash
H="Authorization: Bearer $API_KEY"
ADDR=$(curl -s -X POST -H "$H" -H "content-type: application/json" \
  -d '{"ttl_minutes":30,"label":"signup test"}' https://tempmail.example.workers.dev/api/addresses | jq -r .address)
# ...trigger a signup with $ADDR, then:
curl -s -H "$H" "https://tempmail.example.workers.dev/api/wait?to=$ADDR&timeout=25" | jq .codes
```

## MCP

Endpoint: `POST /mcp` (streamable HTTP, JSON responses, no SSE).

| tool | description |
|---|---|
| `create_address` | new address (`local_part`, `domain`, `label`, `ttl_minutes` all optional) |
| `list_addresses` | addresses with mail and unread counts |
| `list_emails` | list mails (`address`, `query`, `from_contains`, `unread_only`, `limit`) |
| `read_email` | one mail by id, with text, codes and links |
| `wait_for_email` | wait up to ~25 s for a new unread mail to an address |
| `delete_email` | delete one mail |
| `delete_address` | delete an address and its mails |
| `clear_inbox` | delete all mails of one address |

Typical flow: `create_address`, use it on a website → `wait_for_email`, read the code or link from the result.

Add it to a client, for example Claude Code:

```bash
claude mcp add --transport http tempmail https://tempmail.example.workers.dev/mcp \
  --header "Authorization: Bearer <API_KEY>"
```

## Limits

- Mails over 5 MB are rejected
- Attachments are counted but not stored (R2 would be the natural next step)
- Waiting is capped at 25 s per call, call again to keep waiting
- Sending mail is not supported
- D1 and Email Routing free-tier limits apply
