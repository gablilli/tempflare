import PostalMime from "postal-mime";

const MAX_SIZE = 5 * 1024 * 1024; // max mail size: 5mb

// create table on first run (no manual migrations)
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
  ]);
  ready = true;
}

export default {
  // incoming mail from catch-all
  async email(message, env) {
    await init(env);
    if (message.rawSize > MAX_SIZE) {
      message.setReject("Message too large");
      return;
    }
    // parse and store
    const raw = await new Response(message.raw).arrayBuffer();
    const p = await PostalMime.parse(raw);
    const to = message.to.toLowerCase();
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

  // cron: delete old mails
  async scheduled(_event, env) {
    await init(env);
    const days = parseInt(env.RETENTION_DAYS || "7", 10);
    await env.DB.prepare("DELETE FROM emails WHERE received_at < ?")
      .bind(Date.now() - days * 86400000)
      .run();
  },

  // ui + api
  async fetch(request, env) {
    await init(env);
    // secret missing = tell it, instead of a silent 401
    if (!env.ADMIN_PASSWORD) {
      return new Response("ADMIN_PASSWORD secret is not set", { status: 500 });
    }
    if (!(await authorized(request, env))) {
      return new Response("Authentication required", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="TempMail", charset="UTF-8"' },
      });
    }
    // routing
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/" || path === "/index.html") {
      return new Response(PAGE, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "x-frame-options": "DENY",
          "referrer-policy": "no-referrer",
        },
      });
    }

    if (path === "/api/config") {
      return json({
        domains: (env.DOMAINS || "").split(",").map((s) => s.trim()).filter(Boolean),
      });
    }

    if (path === "/api/emails" && request.method === "GET") {
      const to = (url.searchParams.get("to") || "").toLowerCase();
      const q = url.searchParams.get("q") || "";
      let sql = `SELECT id,to_addr,from_addr,from_name,subject,substr(text,1,140) AS preview,attachments,received_at,is_read FROM emails WHERE 1=1`;
      const args = [];
      if (to) { sql += " AND to_addr = ?"; args.push(to); }
      if (q) {
        sql += " AND (subject LIKE ? OR from_addr LIKE ? OR text LIKE ?)";
        const l = "%" + q + "%";
        args.push(l, l, l);
      }
      sql += " ORDER BY received_at DESC LIMIT 200";
      const { results } = await env.DB.prepare(sql).bind(...args).all();
      return json(results);
    }

    if (path === "/api/emails" && request.method === "DELETE") {
      const to = (url.searchParams.get("to") || "").toLowerCase();
      if (to) await env.DB.prepare("DELETE FROM emails WHERE to_addr = ?").bind(to).run();
      else await env.DB.prepare("DELETE FROM emails").run();
      return json({ ok: true });
    }

    const m = path.match(/^\/api\/emails\/([0-9a-f-]{36})$/);
    if (m) {
      const id = m[1];
      if (request.method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM emails WHERE id = ?").bind(id).first();
        if (!row) return json({ error: "not found" }, 404);
        await env.DB.prepare("UPDATE emails SET is_read = 1 WHERE id = ?").bind(id).run();
        return json(row);
      }
      if (request.method === "DELETE") {
        await env.DB.prepare("DELETE FROM emails WHERE id = ?").bind(id).run();
        return json({ ok: true });
      }
    }

    return new Response("Not found", { status: 404 });
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// basic auth, username ignored
async function authorized(request, env) {
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let pass = "";
  try {
    // decode as utf-8 (atob alone breaks non-ascii chars)
    const bytes = Uint8Array.from(atob(h.slice(6)), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    pass = decoded.slice(decoded.indexOf(":") + 1);
  } catch {
    return false;
  }
  // compare hashes: constant length, no length leak
  return safeEqual(await sha256(pass), await sha256(env.ADMIN_PASSWORD.trim()));
}

async function sha256(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// constant-time compare
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// frontend (single html)
const PAGE = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TempMail</title>
<style>
:root{--bg:#f6f7f9;--panel:#fff;--text:#1b1f24;--muted:#6b7280;--line:#e5e7eb;--acc:#2563eb;--sel:#eff4ff}
@media(prefers-color-scheme:dark){:root{--bg:#0e1116;--panel:#161b22;--text:#e6edf3;--muted:#8b949e;--line:#2b323b;--acc:#58a6ff;--sel:#1c2733}}
*{box-sizing:border-box}
body{margin:0;font:14px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--text);height:100vh;display:flex;flex-direction:column}
header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 14px;background:var(--panel);border-bottom:1px solid var(--line)}
header h1{font-size:16px;margin:0 8px 0 0}
input,select,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px 10px}
button{cursor:pointer}button:hover{border-color:var(--acc)}
button.pri{background:var(--acc);border-color:var(--acc);color:#fff}
#addr{min-width:260px;font-family:ui-monospace,monospace}
main{flex:1;display:grid;grid-template-columns:360px 1fr;min-height:0}
#list{overflow:auto;border-right:1px solid var(--line);background:var(--panel)}
.item{padding:10px 14px;border-bottom:1px solid var(--line);cursor:pointer}
.item:hover,.item.sel{background:var(--sel)}
.item.unread .subj{font-weight:700}
.item .top{display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:12px}
.item .from{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .subj{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .prev{color:var(--muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .to{font-size:11px;color:var(--acc);font-family:ui-monospace,monospace}
#view{display:flex;flex-direction:column;min-width:0}
#meta{padding:12px 16px;background:var(--panel);border-bottom:1px solid var(--line)}
#meta h2{margin:0 0 6px;font-size:17px}
#meta .row{color:var(--muted);font-size:12px}
#tools{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center}
#body{flex:1;min-height:0;background:#fff}
#body iframe{width:100%;height:100%;border:0;background:#fff}
#body pre{margin:0;padding:16px;white-space:pre-wrap;word-break:break-word;height:100%;overflow:auto;background:var(--panel);font:13px/1.5 ui-monospace,monospace}
.empty{padding:40px;color:var(--muted);text-align:center}
@media(max-width:800px){main{grid-template-columns:1fr}#view{display:none}body.reading #list{display:none}body.reading #view{display:flex}#back{display:inline-block!important}}
#back{display:none}
</style></head><body>
<header>
  <h1>📬 TempMail</h1>
  <input id="addr" readonly placeholder="Generate an address →">
  <select id="dom"></select>
  <button class="pri" id="gen">New</button>
  <button id="copy">Copy</button>
  <label><input type="checkbox" id="only"> this address only</label>
  <input id="q" placeholder="Search…" style="margin-left:auto">
  <button id="refresh">↻</button>
</header>
<main>
  <div id="list"></div>
  <div id="view"><div class="empty">Select a mail</div></div>
</main>
<script>
// helper
var $=function(s){return document.querySelector(s)};
var current=null,remote=false,mode="html";
function api(p,o){return fetch(p,o).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})}
function rnd(n){var a="abcdefghijkmnpqrstuvwxyz23456789",s="";var b=crypto.getRandomValues(new Uint8Array(n));for(var i=0;i<n;i++)s+=a[b[i]%a.length];return s}
function fmt(t){var d=new Date(t),n=new Date();return d.toDateString()===n.toDateString()?d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"}):d.toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}

api("/api/config").then(function(c){
  c.domains.forEach(function(d){var o=el("option",null,"@"+d);o.value=d;$("#dom").appendChild(o)});
});
// generate random address
$("#gen").onclick=function(){
  var d=$("#dom").value;if(!d)return;
  $("#addr").value=rnd(10)+"@"+d;$("#only").checked=true;load();
};
$("#copy").onclick=function(){if($("#addr").value)navigator.clipboard.writeText($("#addr").value)};
$("#only").onchange=load;$("#refresh").onclick=load;
var t;$("#q").oninput=function(){clearTimeout(t);t=setTimeout(load,300)};

// mail list
function load(){
  var p=new URLSearchParams();
  if($("#only").checked&&$("#addr").value)p.set("to",$("#addr").value);
  if($("#q").value)p.set("q",$("#q").value);
  return api("/api/emails?"+p).then(function(rows){
    var l=$("#list");l.textContent="";
    if(!rows.length){l.appendChild(el("div","empty","No mails"));return}
    rows.forEach(function(r){
      var d=el("div","item"+(r.is_read?"":" unread")+(r.id===current?" sel":""));
      var top=el("div","top");
      top.appendChild(el("span","from",r.from_name||r.from_addr));
      top.appendChild(el("span",null,fmt(r.received_at)));
      d.appendChild(top);
      d.appendChild(el("div","subj",r.subject));
      d.appendChild(el("div","prev",r.preview||""));
      d.appendChild(el("div","to",r.to_addr));
      d.onclick=function(){open(r.id)};
      l.appendChild(d);
    });
  }).catch(function(){});
}

// open a mail
function open(id){
  current=id;
  api("/api/emails/"+id).then(function(m){
    document.body.classList.add("reading");
    var v=$("#view");v.textContent="";
    var meta=el("div",null);meta.id="meta";
    var back=el("button",null,"← Back");back.id="back";back.onclick=function(){document.body.classList.remove("reading")};
    meta.appendChild(back);
    meta.appendChild(el("h2",null,m.subject));
    meta.appendChild(el("div","row","From: "+(m.from_name?m.from_name+" <"+m.from_addr+">":m.from_addr)));
    meta.appendChild(el("div","row","To: "+m.to_addr+" · "+new Date(m.received_at).toLocaleString("en-GB")+(m.attachments?" · 📎 "+m.attachments+" attachments (not stored)":"")));
    var tools=el("div",null);tools.id="tools";
    var hasHtml=!!m.html;
    if(hasHtml){
      var b1=el("button",null,mode==="html"?"Show text":"Show HTML");
      b1.onclick=function(){mode=mode==="html"?"text":"html";render(m)};tools.appendChild(b1);
      var lb=el("label");var cb=document.createElement("input");cb.type="checkbox";cb.checked=remote;
      cb.onchange=function(){remote=cb.checked;render(m)};lb.appendChild(cb);lb.appendChild(document.createTextNode(" remote images"));tools.appendChild(lb);
    }
    var del=el("button",null,"Delete");
    del.onclick=function(){api("/api/emails/"+id,{method:"DELETE"}).then(function(){current=null;v.textContent="";v.appendChild(el("div","empty","Deleted"));document.body.classList.remove("reading");load()})};
    tools.appendChild(del);
    meta.appendChild(tools);v.appendChild(meta);
    var body=el("div",null);body.id="body";v.appendChild(body);
    render(m);load();
  });
}

// html in sandboxed iframe, csp blocks remote imgs
function render(m){
  var b=$("#body");b.textContent="";
  if(m.html&&mode==="html"){
    var f=document.createElement("iframe");
    f.setAttribute("sandbox","allow-popups allow-popups-to-escape-sandbox");
    var csp="default-src 'none'; style-src 'unsafe-inline'; img-src data: cid:"+(remote?" https: http:":"");
    f.srcdoc='<meta http-equiv="Content-Security-Policy" content="'+csp+'"><base target="_blank"><body style="font-family:system-ui,sans-serif;color:#000;background:#fff">'+m.html;
    b.appendChild(f);
  }else{
    var p=document.createElement("pre");p.textContent=m.text||"(empty)";b.appendChild(p);
  }
}

// refresh every 10s
load();setInterval(load,10000);
</script></body></html>`;
