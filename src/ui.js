// frontend (single html)
export const PAGE = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TempMail</title>
<style>
:root{
  --bg:#f5f5f5;--panel:#fff;--hov:#fafafa;--sel:#f0f0f0;
  --text:#171717;--text2:#525252;--muted:#737373;--line:rgba(23,23,23,.08);
  --acc:#2563eb;--pri-bg:#2563eb;--pri-fg:#fff;
  --sans:"Geist","Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  --mono:"Geist Mono","JetBrains Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  --ease:cubic-bezier(.2,0,0,1);
}
@media(prefers-color-scheme:dark){:root{
  --bg:#0f0f0f;--panel:#161616;--hov:#1a1a1a;--sel:#222;
  --text:#ededed;--text2:#a3a3a3;--muted:#8a8a8a;--line:rgba(255,255,255,.08);
  --acc:#6b9bff;--pri-bg:#ededed;--pri-fg:#111;
}}
*{box-sizing:border-box}
body{margin:0;font:400 14px/20px var(--sans);background:var(--bg);color:var(--text);height:100vh;height:100dvh;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased}
.ic{display:inline-flex;flex:none}
.ic svg{display:block}

/* header: one row of 32px controls */
header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 16px;background:var(--panel);border-bottom:1px solid var(--line)}
.logo{display:flex;align-items:center;gap:8px;font-weight:500;margin:0 8px 0 0;font-size:14px;line-height:20px}
.logo .ic{color:var(--text2)}
input,select,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px;height:32px;padding:0 12px;transition:background-color .12s var(--ease),border-color .12s var(--ease),color .12s var(--ease)}
input[type=checkbox]{height:auto;padding:0;accent-color:var(--acc)}
input::placeholder{color:var(--muted)}
button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}
button:hover{background:var(--sel)}
button:active{transform:scale(.98)}
button.pri{background:var(--pri-bg);border-color:var(--pri-bg);color:var(--pri-fg);font-weight:500}
button.pri:hover{opacity:.9}
button.ib{width:32px;padding:0;color:var(--text2)}
button.ib:hover{color:var(--text)}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
label{display:inline-flex;align-items:center;gap:8px;color:var(--text2);font-size:13px}
.grp{display:flex;gap:4px}
#addr{width:300px;max-width:100%;font:500 13px/20px var(--mono);background:var(--panel)}
#q{margin-left:auto;width:200px}
#live{width:6px;height:6px;border-radius:50%;background:var(--acc);margin:0 4px 0 2px;flex:none}
#live.off{background:var(--muted)}

main{flex:1;display:grid;grid-template-columns:360px 1fr;min-height:0}
#list{overflow:auto;border-right:1px solid var(--line);background:var(--panel)}
.item{position:relative;display:grid;gap:2px;padding:12px 16px;border-bottom:1px solid var(--line);cursor:pointer;transition:background-color .12s var(--ease)}
.item:hover{background:var(--hov)}
.item.sel{background:var(--sel);box-shadow:inset 0 0 0 1px var(--line)}
.item .dot{position:absolute;left:6px;top:18px;width:6px;height:6px;border-radius:50%;background:var(--acc)}
.item .top{display:flex;justify-content:space-between;gap:8px;color:var(--text2);font-size:13px;line-height:16px}
.item .from{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .time{font:400 12px/16px var(--mono);color:var(--muted);font-variant-numeric:tabular-nums;flex:none}
.item .subj{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text2)}
.item.unread .subj{font-weight:500;color:var(--text)}
.item .prev{color:var(--muted);font-size:13px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .to{font:400 12px/16px var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

#view{display:flex;flex-direction:column;min-width:0}
#meta{padding:16px 20px;background:var(--panel);border-bottom:1px solid var(--line)}
#meta h2{margin:0 0 8px;font-size:18px;line-height:24px;font-weight:500}
#meta .row{color:var(--text2);font-size:13px;line-height:20px}
#meta .row .t{font-family:var(--mono);font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
#meta .att{display:inline-flex;align-items:center;gap:4px;color:var(--muted)}
#tools{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center}

/* the moment: the code people came here for */
#codes{display:flex;flex-wrap:wrap;gap:16px;padding:12px 20px;background:var(--panel);border-bottom:1px solid var(--line)}
.code{display:flex;align-items:center;gap:12px}
.code .lab{font-size:13px;color:var(--muted)}
.code .val{font:500 24px/32px var(--mono);letter-spacing:.04em;font-variant-numeric:tabular-nums}
.code button{height:28px;padding:0 8px;font-size:13px;gap:4px;color:var(--text2)}

#body{flex:1;min-height:0;background:#fff}
#body iframe{width:100%;height:100%;border:0;background:#fff}
#body pre{margin:0;padding:16px 20px;white-space:pre-wrap;word-break:break-word;height:100%;overflow:auto;background:var(--panel);color:var(--text);font:400 13px/20px var(--mono)}
.empty{padding:40px 24px;color:var(--muted);text-align:center}

#back{display:none}
@media(max-width:800px){
  main{grid-template-columns:1fr}#view{display:none}
  body.reading #list{display:none}body.reading #view{display:flex}
  #back{display:inline-flex!important}
  #q{width:100%;margin-left:0}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body>
<header>
  <div class="logo"><span class="ic" data-i="mail"></span>TempMail</div>
  <div class="grp">
    <input id="addr" readonly placeholder="No address yet" aria-label="Current address">
    <button class="ib" id="copy" aria-label="Copy address" title="Copy address"><span class="ic" data-i="copy"></span></button>
  </div>
  <select id="dom" aria-label="Domain"></select>
  <button class="pri" id="gen">New address</button>
  <label><input type="checkbox" id="only"> This address only</label>
  <input id="q" placeholder="Search" aria-label="Search">
  <button class="ib" id="refresh" aria-label="Refresh" title="Refresh, auto every 10 s"><span class="ic" data-i="refresh"></span></button>
  <span id="live" title="Auto-refresh on"></span>
</header>
<main>
  <div id="list"></div>
  <div id="view"><div class="empty">Select a message</div></div>
</main>
<script>
// icons: one set, 16px, 1.5 stroke
var SVG={
  mail:'<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  copy:'<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  refresh:'<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  back:'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  clip:'<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  trash:'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  check:'<path d="M20 6 9 17l-5-5"/>'
};
function svg(n,s){return '<svg width="'+(s||16)+'" height="'+(s||16)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+SVG[n]+'</svg>'}
function ic(n,s){var e=document.createElement("span");e.className="ic";e.innerHTML=svg(n,s);return e}

// helper
var $=function(s){return document.querySelector(s)};
var current=null,remote=false,mode="html";
function api(p,o){return fetch(p,o).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})}
function fmt(t){var d=new Date(t),n=new Date();return d.toDateString()===n.toDateString()?d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"}):d.toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function live(ok){$("#live").className=ok?"":"off";$("#live").title=ok?"Auto-refresh on":"Offline, retrying"}

document.querySelectorAll("[data-i]").forEach(function(s){s.innerHTML=svg(s.getAttribute("data-i"))});

api("/api/config").then(function(c){
  c.domains.forEach(function(d){var o=el("option",null,"@"+d);o.value=d;$("#dom").appendChild(o)});
});
// create a registered address through the API
$("#gen").onclick=function(){
  var d=$("#dom").value;if(!d)return;
  api("/api/addresses",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({domain:d})})
    .then(function(a){$("#addr").value=a.address;$("#only").checked=true;load()})
    .catch(function(){alert("Could not create address")});
};
function copyText(text,btn,label){
  navigator.clipboard.writeText(text).then(function(){
    var old=btn.innerHTML;btn.innerHTML=svg("check")+(label?"<span>Copied</span>":"");
    setTimeout(function(){btn.innerHTML=old},1200);
  });
}
$("#copy").onclick=function(){if($("#addr").value)copyText($("#addr").value,$("#copy"),false)};
$("#only").onchange=load;$("#refresh").onclick=load;
var t;$("#q").oninput=function(){clearTimeout(t);t=setTimeout(load,300)};

// mail list
function load(){
  var p=new URLSearchParams();
  if($("#only").checked&&$("#addr").value)p.set("to",$("#addr").value);
  if($("#q").value)p.set("q",$("#q").value);
  return api("/api/emails?"+p).then(function(rows){
    live(true);
    var l=$("#list");l.textContent="";
    if(!rows.length){l.appendChild(el("div","empty","No messages"));return}
    rows.forEach(function(r){
      var d=el("div","item"+(r.is_read?"":" unread")+(r.id===current?" sel":""));
      if(!r.is_read)d.appendChild(el("span","dot"));
      var top=el("div","top");
      top.appendChild(el("span","from",r.from_name||r.from_addr));
      top.appendChild(el("span","time",fmt(r.received_at)));
      d.appendChild(top);
      d.appendChild(el("div","subj",r.subject));
      d.appendChild(el("div","prev",r.preview||""));
      d.appendChild(el("div","to",r.to_addr));
      d.onclick=function(){open(r.id)};
      l.appendChild(d);
    });
  }).catch(function(){live(false)});
}

// open a mail
function open(id){
  current=id;
  api("/api/emails/"+id).then(function(m){
    document.body.classList.add("reading");
    var v=$("#view");v.textContent="";
    var meta=el("div",null);meta.id="meta";
    var back=el("button",null);back.id="back";back.appendChild(ic("back"));back.appendChild(el("span",null,"Back"));
    back.style.marginBottom="12px";
    back.onclick=function(){document.body.classList.remove("reading")};
    meta.appendChild(back);
    meta.appendChild(el("h2",null,m.subject));
    meta.appendChild(el("div","row","From: "+(m.from_name?m.from_name+" <"+m.from_addr+">":m.from_addr)));
    var to=el("div","row","To: "+m.to_addr+" · ");
    to.appendChild(el("span","t",new Date(m.received_at).toLocaleString("en-GB")));
    if(m.attachments){
      to.appendChild(document.createTextNode(" · "));
      var at=el("span","att");at.appendChild(ic("clip",14));
      at.appendChild(el("span",null,m.attachments+(m.attachments===1?" attachment":" attachments")+", not stored"));
      to.appendChild(at);
    }
    meta.appendChild(to);
    var tools=el("div",null);tools.id="tools";
    var hasHtml=!!m.html;
    if(hasHtml){
      var b1=el("button",null,mode==="html"?"Show text":"Show HTML");
      b1.onclick=function(){mode=mode==="html"?"text":"html";render(m);b1.textContent=mode==="html"?"Show text":"Show HTML"};tools.appendChild(b1);
      var lb=el("label");var cb=document.createElement("input");cb.type="checkbox";cb.checked=remote;
      cb.onchange=function(){remote=cb.checked;render(m)};lb.appendChild(cb);lb.appendChild(document.createTextNode("Remote images"));tools.appendChild(lb);
    }
    var del=el("button",null);del.appendChild(ic("trash"));del.appendChild(el("span",null,"Delete"));
    del.onclick=function(){api("/api/emails/"+id,{method:"DELETE"}).then(function(){current=null;v.textContent="";v.appendChild(el("div","empty","Message deleted"));document.body.classList.remove("reading");load()})};
    tools.appendChild(del);
    meta.appendChild(tools);v.appendChild(meta);
    var body=el("div",null);body.id="body";v.appendChild(body);
    render(m);load();
    // the moment: show verification codes above the body
    api("/api/emails/"+id+"/extract").then(function(x){
      if(current!==id||!x.codes||!x.codes.length)return;
      var c=el("div",null);c.id="codes";
      x.codes.slice(0,2).forEach(function(code){
        var w=el("div","code");
        w.appendChild(el("span","lab","Code"));
        w.appendChild(el("span","val",code));
        var b=el("button",null);b.innerHTML=svg("copy",14)+"<span>Copy</span>";
        b.onclick=function(){copyText(code,b,true)};
        w.appendChild(b);c.appendChild(w);
      });
      v.insertBefore(c,body);
    }).catch(function(){});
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
