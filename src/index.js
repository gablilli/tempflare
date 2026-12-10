import PostalMime from "postal-mime";
import { PAGE } from "./ui.js";

const MAX_SIZE = 5 * 1024 * 1024; // max mail size: 5mb
const LOCAL_RE = /^[a-z0-9][a-z0-9._+-]{0,63}$/;
const MAX_WAIT_S = 25;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- db ----------
let ready = false;
async function init(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS emails (
      id TEXT PRIMARY KEY, to_addr TEXT NOT NULL, domain TEXT NOT NULL,
      from_addr TEXT, from_name TEXT, subject TEXT, text TEXT, html TEXT,
      attachments INTEGER DEFAULT 0, received_at INTEGER NOT NULL, is_read INTEGER DEFAULT 0)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_to ON emails (to_addr, received_at DESC)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_recv ON emails (received_at DESC)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS addresses (
      addr TEXT PRIMARY KEY, domain TEXT NOT NULL, label TEXT,
      created_at INTEGER NOT NULL, expires_at INTEGER)`),
  ]);
  ready = true;
}

// ---------- helpers ----------
const getDomains = (env) => (env.DOMAINS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const like = (s) => "%" + String(s).replace(/[\\%_]/g, "\\$&") + "%";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...extra },
  });
}

function rnd(n) {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = "";
  for (let i = 0; i < n; i++) s += a[b[i] % a.length];
  return s;
}

function htmlToText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

// pull verification codes and links out of a mail
function extract(m) {
  const text = m.text || htmlToText(m.html || "");
  const codes = new Set();
  const kw = /(?:code|otp|pin|passcode|verification|verify|token)\D{0,40}?(\d{4,8})\b/gi;
  for (const x of ((m.subject || "") + " " + text).matchAll(kw)) codes.add(x[1]);
  if (!codes.size) for (const x of text.matchAll(/\b\d{6}\b/g)) codes.add(x[0]);
  const links = new Set();
  for (const x of text.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) links.add(x[0]);
  for (const x of (m.html || "").matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)) links.add(x[1].replace(/&amp;/g, "&"));
  return { codes: [...codes].slice(0, 5), links: [...links].slice(0, 30) };
}

// ---------- core operations (shared by REST + MCP) ----------
async function createAddress(env, { local, domain, label, ttl_minutes } = {}) {
  const domains = getDomains(env);
  domain = String(domain || domains[0] || "").toLowerCase();
  if (!domains.includes(domain)) throw new HttpError(400, "domain not allowed, use one of: " + domains.join(", "));
  local = local ? String(local).toLowerCase() : rnd(10);
  if (!LOCAL_RE.test(local)) throw new HttpError(400, "invalid local part (a-z 0-9 . _ + -, max 64)");
  const addr = local + "@" + domain;
  const exists = await env.DB.prepare("SELECT 1 AS x FROM addresses WHERE addr = ?").bind(addr).first();
  if (exists) throw new HttpError(409, "address already exists");
  const now = Date.now();
  const ttl = Number(ttl_minutes) > 0 ? Math.min(Number(ttl_minutes), 60 * 24 * 30) : 0;
  const expires_at = ttl ? now + ttl * 60000 : null;
  await env.DB.prepare("INSERT INTO addresses (addr,domain,label,created_at,expires_at) VALUES (?,?,?,?,?)")
    .bind(addr, domain, label || null, now, expires_at).run();
  return { address: addr, domain, label: label || null, created_at: now, expires_at };
}

async function listAddresses(env) {
  const { results } = await env.DB.prepare(
    `SELECT a.addr AS address, a.label, a.created_at, a.expires_at,
       (SELECT COUNT(*) FROM emails e WHERE e.to_addr = a.addr) AS mails,
       (SELECT COUNT(*) FROM emails e WHERE e.to_addr = a.addr AND e.is_read = 0) AS unread
     FROM addresses a ORDER BY a.created_at DESC LIMIT 500`
  ).all();
  return results;
}

async function deleteAddress(env, addr) {
  addr = String(addr).toLowerCase();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM emails WHERE to_addr = ?").bind(addr),
    env.DB.prepare("DELETE FROM addresses WHERE addr = ?").bind(addr),
  ]);
  return { ok: true };
}

function buildFilter({ to, q, from, subject, since, unread }) {
  const where = ["1=1"], args = [];
  if (to) { where.push("to_addr = ?"); args.push(String(to).toLowerCase()); }
  if (q) {
    where.push("(subject LIKE ? ESCAPE '\\' OR from_addr LIKE ? ESCAPE '\\' OR text LIKE ? ESCAPE '\\')");
    const l = like(q); args.push(l, l, l);
  }
  if (from) {
    where.push("(from_addr LIKE ? ESCAPE '\\' OR from_name LIKE ? ESCAPE '\\')");
    const l = like(from); args.push(l, l);
  }
  if (subject) { where.push("subject LIKE ? ESCAPE '\\'"); args.push(like(subject)); }
  if (since) { where.push("received_at > ?"); args.push(Number(since)); }
  if (unread) where.push("is_read = 0");
  return { where: where.join(" AND "), args };
}

async function listEmails(env, f = {}) {
  const { where, args } = buildFilter(f);
  const limit = Math.min(Math.max(parseInt(f.limit || "50", 10) || 50, 1), 200);
  const { results } = await env.DB.prepare(
    `SELECT id,to_addr,from_addr,from_name,subject,substr(text,1,140) AS preview,attachments,received_at,is_read
     FROM emails WHERE ${where} ORDER BY received_at DESC LIMIT ${limit}`
  ).bind(...args).all();
  return results;
}

async function getEmail(env, id, markRead = true) {
  const row = await env.DB.prepare("SELECT * FROM emails WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "not found");
  if (markRead && !row.is_read) await env.DB.prepare("UPDATE emails SET is_read = 1 WHERE id = ?").bind(id).run();
  return row;
}

// long-poll: first unread mail matching the filter (marks it read)
async function waitForEmail(env, f = {}) {
  const timeout = Math.min(Math.max(Number(f.timeout) || 20, 1), MAX_WAIT_S) * 1000;
  const { where, args } = buildFilter({ ...f, unread: !f.include_read });
  const end = Date.now() + timeout;
  do {
    const row = await env.DB.prepare(`SELECT * FROM emails WHERE ${where} ORDER BY received_at ASC LIMIT 1`)
      .bind(...args).first();
    if (row) {
      await env.DB.prepare("UPDATE emails SET is_read = 1 WHERE id = ?").bind(row.id).run();
      return row;
    }
    await sleep(1500);
  } while (Date.now() < end);
  return null;
}

async function deleteEmail(env, id) {
  await env.DB.prepare("DELETE FROM emails WHERE id = ?").bind(id).run();
  return { ok: true };
}

async function clearEmails(env, to) {
  if (to) await env.DB.prepare("DELETE FROM emails WHERE to_addr = ?").bind(String(to).toLowerCase()).run();
  else await env.DB.prepare("DELETE FROM emails").run();
  return { ok: true };
}

// ---------- MCP (streamable HTTP, JSON responses) ----------
const TOOLS = [
  {
    name: "create_address",
    description: "Create a new temporary email address. Use it to sign up somewhere, then call wait_for_email.",
    inputSchema: {
      type: "object",
      properties: {
        local_part: { type: "string", description: "Part before the @. Random if omitted." },
        domain: { type: "string", description: "One of the configured domains. First one if omitted." },
        label: { type: "string", description: "Note, e.g. the service it is for." },
        ttl_minutes: { type: "number", description: "Auto-delete the address and its mails after this many minutes." },
      },
    },
  },
  { name: "list_addresses", description: "List created addresses with mail/unread counts.", inputSchema: { type: "object", properties: {} } },
  {
    name: "list_emails",
    description: "List mails (newest first, with preview). Does not mark as read.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string" }, query: { type: "string", description: "Search subject, sender, body." },
        from_contains: { type: "string" }, unread_only: { type: "boolean" }, limit: { type: "number" },
      },
    },
  },
  {
    name: "read_email",
    description: "Read one mail by id. Returns text body plus extracted verification codes and links.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, include_html: { type: "boolean" } },
      required: ["id"],
    },
  },
  {
    name: "wait_for_email",
    description: "Wait (up to ~25s) for a new unread mail to an address. Returns it with codes and links, or says none arrived; call again to keep waiting.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string" }, from_contains: { type: "string" },
        subject_contains: { type: "string" }, timeout_seconds: { type: "number" },
      },
      required: ["address"],
    },
  },
  { name: "delete_email", description: "Delete one mail.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "delete_address", description: "Delete an address and all its mails.", inputSchema: { type: "object", properties: { address: { type: "string" } }, required: ["address"] } },
  { name: "clear_inbox", description: "Delete all mails of one address (keeps the address).", inputSchema: { type: "object", properties: { address: { type: "string" } }, required: ["address"] } },
];

function slim(m, withHtml) {
  const x = extract(m);
  const text = (m.text || htmlToText(m.html || "")).slice(0, 20000);
  const out = {
    id: m.id, from: m.from_name ? `${m.from_name} <${m.from_addr}>` : m.from_addr, to: m.to_addr,
    subject: m.subject, received_at: m.received_at, attachments: m.attachments,
    codes: x.codes, links: x.links, text,
  };
  if (withHtml) out.html = (m.html || "").slice(0, 50000);
  return out;
}

async function runTool(env, name, a = {}) {
  switch (name) {
    case "create_address":
      return createAddress(env, { local: a.local_part, domain: a.domain, label: a.label, ttl_minutes: a.ttl_minutes });
    case "list_addresses":
      return listAddresses(env);
    case "list_emails":
      return listEmails(env, { to: a.address, q: a.query, from: a.from_contains, unread: a.unread_only, limit: a.limit });
    case "read_email":
      return slim(await getEmail(env, a.id), a.include_html);
    case "wait_for_email": {
      const m = await waitForEmail(env, { to: a.address, from: a.from_contains, subject: a.subject_contains, timeout: a.timeout_seconds });
      return m ? slim(m) : { received: false, note: "No new mail yet. Call again to keep waiting." };
    }
    case "delete_email":
      return deleteEmail(env, a.id);
    case "delete_address":
      return deleteAddress(env, a.address);
    case "clear_inbox":
      if (!a.address) throw new HttpError(400, "address required");
      return clearEmails(env, a.address);
    default:
      throw new HttpError(404, "unknown tool " + name);
  }
}

async function handleRpc(msg, env) {
  const id = msg && msg.id;
  if (!msg || msg.jsonrpc !== "2.0" || !msg.method) return { jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message: "Invalid Request" } };
  if (id === undefined || id === null) return null; // notification
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  switch (msg.method) {
    case "initialize":
      return ok({
        protocolVersion: (msg.params && msg.params.protocolVersion) || "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "tempmail", version: "2.0.0" },
        instructions: "Temporary inbox. Flow: create_address -> use it on a website -> wait_for_email -> read codes/links from the result.",
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const p = msg.params || {};
      try {
        const out = await runTool(env, p.name, p.arguments);
        return ok({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }] });
      } catch (e) {
        return ok({ isError: true, content: [{ type: "text", text: e.message || "error" }] });
      }
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
  }
}

async function mcp(request, env) {
  if (request.method !== "POST") return new Response("Use POST", { status: 405, headers: { Allow: "POST" } });
  let msg;
  try { msg = await request.json(); } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  if (Array.isArray(msg)) {
    const res = (await Promise.all(msg.map((m) => handleRpc(m, env)))).filter(Boolean);
    return res.length ? json(res) : new Response(null, { status: 202 });
  }
  const res = await handleRpc(msg, env);
  return res ? json(res) : new Response(null, { status: 202 });
}

// ---------- worker ----------
export default {
  // incoming mail from catch-all
  async email(message, env) {
    await init(env);
    if (message.rawSize > MAX_SIZE) {
      message.setReject("Message too large");
      return;
    }
    const to = message.to.toLowerCase();
    // STRICT=true: only accept mail for addresses created via the API/MCP
    if (env.STRICT === "true") {
      const a = await env.DB.prepare("SELECT expires_at FROM addresses WHERE addr = ?").bind(to).first();
      if (!a || (a.expires_at && a.expires_at < Date.now())) {
        message.setReject("Unknown recipient");
        return;
      }
    }
    const raw = await new Response(message.raw).arrayBuffer();
    const p = await PostalMime.parse(raw);
    await env.DB.prepare(
      `INSERT INTO emails (id,to_addr,domain,from_addr,from_name,subject,text,html,attachments,received_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    )
      .bind(
        crypto.randomUUID(),
        to,
        to.split("@")[1] || "",
        (p.from && p.from.address) || message.from,
        (p.from && p.from.name) || "",
        p.subject || "(no subject)",
        p.text || "",
        p.html || "",
        (p.attachments && p.attachments.length) || 0,
        Date.now()
      )
      .run();
  },

  // cron: delete expired addresses + old mails
  async scheduled(_event, env) {
    await init(env);
    const now = Date.now();
    const days = parseInt(env.RETENTION_DAYS || "7", 10);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM emails WHERE to_addr IN (SELECT addr FROM addresses WHERE expires_at IS NOT NULL AND expires_at < ?)").bind(now),
      env.DB.prepare("DELETE FROM addresses WHERE expires_at IS NOT NULL AND expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM emails WHERE received_at < ?").bind(now - days * 86400000),
    ]);
  },

  // ui + api + mcp
  async fetch(request, env) {
    await init(env);
    if (!env.ADMIN_PASSWORD && !env.API_KEY) {
      return new Response("ADMIN_PASSWORD (or API_KEY) secret is not set", { status: 500 });
    }
    const url = new URL(request.url);
    const path = url.pathname;
    const isApi = path.startsWith("/api/") || path === "/mcp";

    if (!(await authorized(request, env, url))) {
      if (isApi) return json({ error: "unauthorized" }, 401, { "WWW-Authenticate": 'Bearer realm="TempMail"' });
      return new Response("Authentication required", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="TempMail", charset="UTF-8"' },
      });
    }

    try {
      if (path === "/" || path === "/index.html") {
        return new Response(PAGE, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "x-frame-options": "DENY",
            "referrer-policy": "no-referrer",
          },
        });
      }

      if (path === "/mcp") return await mcp(request, env);

      if (path === "/api/config") return json({ domains: getDomains(env), strict: env.STRICT === "true" });

      // --- addresses ---
      if (path === "/api/addresses") {
        if (request.method === "GET") return json(await listAddresses(env));
        if (request.method === "POST") {
          const b = await request.json().catch(() => ({}));
          return json(await createAddress(env, { local: b.local, domain: b.domain, label: b.label, ttl_minutes: b.ttl_minutes }), 201);
        }
      }
      let m = path.match(/^\/api\/addresses\/([^/]+)$/);
      if (m && request.method === "DELETE") return json(await deleteAddress(env, decodeURIComponent(m[1])));

      // --- emails ---
      if (path === "/api/emails" && request.method === "GET") {
        const g = (k) => url.searchParams.get(k) || "";
        return json(await listEmails(env, {
          to: g("to"), q: g("q"), from: g("from"), subject: g("subject"),
          since: g("since"), unread: g("unread") === "1", limit: g("limit"),
        }));
      }
      if (path === "/api/emails" && request.method === "DELETE") {
        return json(await clearEmails(env, url.searchParams.get("to")));
      }

      // long-poll: GET /api/wait?to=a@b.c&from=&subject=&timeout=20
      if (path === "/api/wait" && request.method === "GET") {
        const g = (k) => url.searchParams.get(k) || "";
        if (!g("to")) throw new HttpError(400, "to required");
        const row = await waitForEmail(env, {
          to: g("to"), from: g("from"), subject: g("subject"), since: g("since"),
          timeout: g("timeout"), include_read: g("include_read") === "1",
        });
        return row ? json({ ...row, ...extract(row) }) : json({ received: false });
      }

      m = path.match(/^\/api\/emails\/([0-9a-f-]{36})$/);
      if (m) {
        if (request.method === "GET") {
          const row = await getEmail(env, m[1], url.searchParams.get("mark_read") !== "0");
          return json(row);
        }
        if (request.method === "DELETE") return json(await deleteEmail(env, m[1]));
      }
      m = path.match(/^\/api\/emails\/([0-9a-f-]{36})\/extract$/);
      if (m && request.method === "GET") return json(extract(await getEmail(env, m[1], false)));

      return json({ error: "not found" }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      return json({ error: "internal error" }, 500);
    }
  },
};

// ---------- auth: Basic (UI), Bearer / X-API-Key (API), ?key= (MCP only) ----------
async function authorized(request, env, url) {
  const cands = [];
  const h = request.headers.get("Authorization") || "";
  if (h.startsWith("Basic ")) {
    try {
      const bytes = Uint8Array.from(atob(h.slice(6)), (c) => c.charCodeAt(0));
      const d = new TextDecoder().decode(bytes);
      cands.push(d.slice(d.indexOf(":") + 1));
    } catch {}
  } else if (h.startsWith("Bearer ")) {
    cands.push(h.slice(7).trim());
  }
  const xk = request.headers.get("X-API-Key");
  if (xk) cands.push(xk);
  if (url.pathname === "/mcp" && url.searchParams.get("key")) cands.push(url.searchParams.get("key"));
  if (!cands.length) return false;

  const secrets = [env.ADMIN_PASSWORD, env.API_KEY].filter(Boolean).map((s) => s.trim());
  let ok = false;
  for (const c of cands) {
    const hc = await sha256(c);
    for (const s of secrets) if (safeEqual(hc, await sha256(s))) ok = true;
  }
  return ok;
}

async function sha256(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
