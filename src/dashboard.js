// 監控儀表板 HTML 產生器（雙語、雙主題、RWD、自動刷新）
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

// 標題常見 HTML 實體先解碼，避免 &mdash; 之類原樣顯示
function decodeEntities(s) {
  return String(s ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip|middot|bull|lsquo|rsquo|ldquo|rdquo);/g,
      (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
        mdash: "—", ndash: "–", hellip: "…", middot: "·", bull: "•",
        lsquo: "'", rsquo: "'", ldquo: "“", rdquo: "”" }[e]));
}

function et(s) {
  return esc(decodeEntities(s));
}

const BOARD_META = {
  消息公告: { en: "Announcements", color: "#3b82f6" },
  活動訊息: { en: "Events", color: "#10b981" },
  榮譽榜: { en: "Honor Roll", color: "#f59e0b" },
  國際交流: { en: "International", color: "#a855f7" },
  教務研習: { en: "Workshops", color: "#ef4444" },
};

export function renderDashboard({ stats, lastNid, sentLog, boards, viewUrl, subsCount = 0 }) {
  const healthy =
    stats.lastRunAt && Date.now() - new Date(stats.lastRunAt).getTime() < 2.5 * 3600e3;

  const boardCards = boards
    .map(({ board, items, error }) => {
      const meta = BOARD_META[board] || { en: board, color: "#64748b" };
      const rows = error
        ? `<li class="row err">feed error: ${esc(error)}</li>`
        : items
            .map(
              (n) => `<li class="row">
                <span class="mono nid">#${esc(n.newsId)}</span>
                <span class="row-main"><a href="${viewUrl(n.newsId)}" target="_blank">${et(n.title)}</a>
                <span class="meta">${esc(n.unit_name || "")} · ${esc(n.time || "")}</span></span>
              </li>`
            )
            .join("");
      return `<section class="card feed">
        <header><span class="chip" style="--c:${meta.color}"></span>
          <h2><span class="lang-en">${esc(meta.en)}</span><span class="lang-zh">${esc(board)}</span></h2>
          <span class="mono feed-top">${items[0] ? "#" + esc(items[0].newsId) : "—"}</span>
        </header>
        <ul>${rows}</ul>
      </section>`;
    })
    .join("");

  const logRows = sentLog.length
    ? sentLog
        .slice(0, 30)
        .map((e) => {
          const meta = BOARD_META[e.board] || { en: e.board, color: "#64748b" };
          return `<li class="row">
            <span class="tag" style="--c:${meta.color}"><span class="lang-en">${esc(meta.en)}</span><span class="lang-zh">${esc(e.board)}</span></span>
            <span class="row-main"><a href="${viewUrl(e.nid)}" target="_blank">${et(e.title)}</a>
            <span class="meta mono">#${esc(e.nid)} · <time datetime="${esc(e.at)}"></time></span></span>
          </li>`;
        })
        .join("")
    : `<li class="row muted"><span class="lang-en">No deliveries recorded yet</span><span class="lang-zh">還沒有寄信記錄</span></li>`;

  const data = JSON.stringify({
    lastRunAt: stats.lastRunAt,
    lastSentAt: stats.lastSentAt,
    sentDates: sentLog.map((e) => e.at),
  });

  return `<!doctype html>
<html lang="en" data-theme="dark" data-lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AHSNCCU Announce Monitor</title>
<meta name="description" content="政大附中公告追蹤 — hourly monitoring of AHSNCCU school announcements with instant email delivery.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="AHSNCCU Announce Monitor">
<meta property="og:title" content="AHSNCCU Announce Monitor">
<meta property="og:description" content="政大附中公告追蹤 · 每小時自動檢查 · Email 即時通知 — live status, delivery log and latest school announcements.">
<meta property="og:url" content="https://ann.ahsnccu.pg72.tw/">
<meta property="og:image" content="https://ann.ahsnccu.pg72.tw/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="AHSNCCU Announce Monitor">
<meta name="twitter:description" content="政大附中公告追蹤 · 每小時自動檢查 · Email 即時通知">
<meta name="twitter:image" content="https://ann.ahsnccu.pg72.tw/og.png">
<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>📡</text></svg>">
<style>
  :root{
    --bg:#05070d;--bg2:#0a0f1c;--panel:#0d1424;--panel2:#111a30;--line:#1c2947;
    --text:#e2e8f5;--dim:#7787a8;--faint:#4a5772;
    --ok:#22d3ae;--bad:#fb7185;--accent:#5b9dff;
    --grid:#14203a;
  }
  [data-theme="light"]{
    --bg:#f4f6fb;--bg2:#eef1f8;--panel:#ffffff;--panel2:#f7f9fe;--line:#dde4f0;
    --text:#16233f;--dim:#5d6b89;--faint:#93a0ba;
    --ok:#0ca678;--bad:#e5484d;--accent:#2563eb;
    --grid:#e3e9f4;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  html{scrollbar-color:var(--line) transparent}
  body{
    background:
      linear-gradient(transparent 31px,var(--grid) 32px) 0 0/100% 32px,
      linear-gradient(90deg,transparent 31px,var(--grid) 32px) 0 0/32px 100%,
      radial-gradient(900px 480px at 85% -10%,color-mix(in srgb,var(--accent) 14%,transparent),transparent 65%),
      var(--bg);
    color:var(--text);min-height:100vh;
    font-family:ui-sans-serif,system-ui,"Inter","PingFang TC","Noto Sans TC",sans-serif;
    font-size:14px;line-height:1.55;
    padding:0 16px 96px;
    transition:background .25s,color .25s;
  }
  .mono{font-family:ui-monospace,"SF Mono","JetBrains Mono",Menlo,monospace;font-variant-numeric:tabular-nums}
  a{color:inherit;text-decoration:none} a:hover{color:var(--accent)}
  .wrap{max-width:1160px;margin:0 auto}

  /* 語言切換：預設英文 */
  .lang-zh{display:none}
  [data-lang="zh"] .lang-zh{display:inline}
  [data-lang="zh"] .lang-en{display:none}

  /* topbar */
  .topbar{display:flex;align-items:center;gap:12px;padding:18px 0 14px;flex-wrap:wrap}
  .logo{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.04em}
  .logo .sig{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;
    background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 30%,transparent),transparent);
    border:1px solid var(--line);font-size:16px}
  .logo small{display:block;font-weight:500;color:var(--dim);font-size:11px;letter-spacing:.14em;text-transform:uppercase}
  .spacer{flex:1}
  .pill{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;
    padding:5px 12px;border-radius:999px;border:1px solid var(--line);background:var(--panel)}
  .pill .dot{width:7px;height:7px;border-radius:50%}
  .pill.ok{color:var(--ok)} .pill.ok .dot{background:var(--ok);animation:pulse 2.2s infinite}
  .pill.bad{color:var(--bad)} .pill.bad .dot{background:var(--bad)}
  @keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ok) 45%,transparent)}70%{box-shadow:0 0 0 7px transparent}100%{box-shadow:0 0 0 0 transparent}}
  .ctl{display:flex;gap:8px}
  .btn{cursor:pointer;border:1px solid var(--line);background:var(--panel);color:var(--dim);
    border-radius:9px;padding:6px 11px;font-size:12px;font-weight:600;transition:.15s}
  .btn:hover{color:var(--text);border-color:var(--accent)}

  /* metrics */
  .metrics{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:14px 0 12px}
  @media(max-width:880px){.metrics{grid-template-columns:repeat(2,1fr)}.metrics .tile:first-child{grid-column:span 2}}
  .tile{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);
    border-radius:13px;padding:14px 16px;position:relative;overflow:hidden}
  .tile::after{content:"";position:absolute;inset:0 0 auto 0;height:2px;
    background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--accent) 55%,transparent),transparent);opacity:.5}
  .tile .k{color:var(--dim);font-size:10.5px;font-weight:600;letter-spacing:.13em;text-transform:uppercase;margin-bottom:7px}
  .tile .v{font-size:24px;font-weight:700}
  .tile .v small{font-size:12px;color:var(--dim);font-weight:500;margin-left:5px}
  .tile .sub{color:var(--faint);font-size:11px;margin-top:3px}

  /* sections */
  .card{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:16px 18px;margin-bottom:12px}
  .card>header,.card h2{display:flex;align-items:center;gap:9px}
  .card h2{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
  .card>header{margin-bottom:10px}
  .chip{width:8px;height:8px;border-radius:2.5px;background:var(--c)}
  .feed-top{margin-left:auto;color:var(--faint);font-size:11px}

  /* activity bars */
  .bars{display:flex;align-items:flex-end;gap:5px;height:64px;margin-top:6px}
  .bars .b{flex:1;min-width:6px;border-radius:3px 3px 0 0;position:relative;
    background:linear-gradient(180deg,var(--accent),color-mix(in srgb,var(--accent) 35%,transparent))}
  .bars .b.zero{height:3px!important;background:var(--line)}
  .bars .b:hover::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 6px);left:50%;
    transform:translateX(-50%);background:var(--panel2);border:1px solid var(--line);color:var(--text);
    font-size:10.5px;padding:3px 7px;border-radius:6px;white-space:nowrap;z-index:5}
  .bars-x{display:flex;justify-content:space-between;color:var(--faint);font-size:10px;margin-top:5px}

  ul{list-style:none}
  .row{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line);align-items:baseline}
  .row:first-child{border-top:none}
  .row-main{min-width:0}
  .row-main a{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media(max-width:640px){.row-main a{white-space:normal}}
  .meta{display:block;color:var(--faint);font-size:11.5px;margin-top:1px}
  .nid{color:var(--faint);font-size:11.5px;flex:none}
  .tag{flex:none;font-size:10.5px;font-weight:700;border-radius:6px;padding:2px 8px;
    color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent)}
  .muted{color:var(--dim)} .err{color:var(--bad)}

  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .grid .card{min-width:0}
  @media(max-width:820px){.grid{grid-template-columns:1fr}}

  /* subscribe card */
  .sub-card{display:flex;flex-direction:column}
  .sub-desc{color:var(--dim);font-size:13px;margin-bottom:14px}
  .sub-form{display:flex;gap:8px}
  .sub-form input{flex:1;min-width:0;background:var(--panel2);border:1px solid var(--line);color:var(--text);
    border-radius:9px;padding:9px 13px;font-size:13.5px;font-family:inherit;outline:none;transition:.15s}
  .sub-form input:focus{border-color:var(--accent)}
  .sub-form input::placeholder{color:var(--faint)}
  .sub-btn{cursor:pointer;border:none;background:var(--accent);color:#fff;font-weight:700;font-size:13px;
    border-radius:9px;padding:9px 18px;transition:.15s;white-space:nowrap}
  [data-theme="dark"] .sub-btn{color:#05070d}
  .sub-btn:hover{filter:brightness(1.12)}
  .sub-btn:disabled{opacity:.55;cursor:default}
  .sub-msg{font-size:12.5px;margin-top:10px;min-height:1em;border-radius:9px;transition:.2s}
  .sub-msg.good{color:var(--ok);background:color-mix(in srgb,var(--ok) 9%,transparent);
    border:1px solid color-mix(in srgb,var(--ok) 30%,transparent);padding:9px 13px}
  .sub-msg.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 9%,transparent);
    border:1px solid color-mix(in srgb,var(--bad) 30%,transparent);padding:9px 13px}
  .sub-steps{list-style:none;margin:0 0 14px;display:flex;flex-direction:column;gap:8px}
  .sub-steps li{display:flex;gap:10px;align-items:baseline;font-size:12.5px;color:var(--dim);line-height:1.55;transition:.2s}
  .sub-steps li b{flex:none;width:20px;height:20px;border-radius:50%;display:inline-grid;place-items:center;
    font-size:11px;background:var(--panel2);border:1px solid var(--line);color:var(--dim);transform:translateY(3px)}
  .sub-steps li.hot{color:var(--text)}
  .sub-steps li.hot b{background:color-mix(in srgb,var(--accent) 16%,transparent);border-color:var(--accent);color:var(--accent)}

  footer{color:var(--faint);font-size:11.5px;text-align:center;margin-top:30px;letter-spacing:.03em}
  footer .mono{color:var(--dim)}
  footer a{color:var(--dim);text-decoration:underline;text-underline-offset:2px}
  footer a:hover{color:var(--accent)}
</style>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <div class="logo">
      <span class="sig">📡</span>
      <span>AHSNCCU<small><span class="lang-en">Announce Monitor</span><span class="lang-zh">公告監控中心</span></small></span>
    </div>
    <span class="pill ${healthy ? "ok" : "bad"}"><span class="dot"></span>
      <span class="lang-en">${healthy ? "OPERATIONAL" : "STALLED"}</span>
      <span class="lang-zh">${healthy ? "運作中" : "已停擺"}</span></span>
    <div class="spacer"></div>
    <div class="ctl">
      <button class="btn" id="langBtn">中文</button>
      <button class="btn" id="themeBtn">☀</button>
    </div>
  </div>

  <div class="metrics">
    <div class="tile"><div class="k"><span class="lang-en">Cursor NID</span><span class="lang-zh">目前進度</span></div>
      <div class="v mono">#${esc(lastNid)}</div>
      <div class="sub"><span class="lang-en">global sequence</span><span class="lang-zh">全站流水號</span></div></div>
    <div class="tile"><div class="k"><span class="lang-en">Delivered</span><span class="lang-zh">累計寄出</span></div>
      <div class="v mono">${esc(stats.totalSent)}<small><span class="lang-en">emails</span><span class="lang-zh">封</span></small></div></div>
    <div class="tile"><div class="k"><span class="lang-en">Checks</span><span class="lang-zh">累計檢查</span></div>
      <div class="v mono">${esc(stats.totalRuns)}<small><span class="lang-en">runs</span><span class="lang-zh">次</span></small></div></div>
    <div class="tile"><div class="k"><span class="lang-en">Last Check</span><span class="lang-zh">上次檢查</span></div>
      <div class="v" style="font-size:17px" id="lastRun">—</div>
      <div class="sub mono" id="lastRunAbs"></div></div>
    <div class="tile"><div class="k"><span class="lang-en">Last Delivery</span><span class="lang-zh">上次寄信</span></div>
      <div class="v" style="font-size:17px" id="lastSent">—</div>
      <div class="sub mono" id="lastSentAbs"></div></div>
  </div>

  <section class="card">
    <header><h2><span class="lang-en">Delivery Activity · 14d</span><span class="lang-zh">寄信活動 · 14 天</span></h2></header>
    <div class="bars" id="bars"></div>
    <div class="bars-x"><span id="barsFrom"></span><span id="barsTo"></span></div>
  </section>

  <section class="card">
    <header><h2><span class="lang-en">Delivery Log</span><span class="lang-zh">最近寄出的通知</span></h2></header>
    <ul>${logRows}</ul>
  </section>

  <div class="grid">${boardCards}
    <section class="card sub-card">
      <header><span class="chip" style="--c:#5b9dff"></span>
        <h2><span class="lang-en">Subscribe</span><span class="lang-zh">訂閱通知</span></h2>
        <span class="mono feed-top">${subsCount} <span class="lang-en">subscribers</span><span class="lang-zh">位訂閱者</span></span>
      </header>
      <p class="sub-desc">
        <span class="lang-en">Get every new school announcement in your inbox — title, full content and attachments, checked hourly. Free, and every email has a one-click unsubscribe link.</span>
        <span class="lang-zh">每則新公告直接寄到你的信箱 — 標題、完整內文與附件，每小時自動檢查。完全免費，每封信內都有一鍵取消訂閱連結。</span>
      </p>
      <ol class="sub-steps">
        <li id="step1"><b>1</b><span>
          <span class="lang-en">Enter your email below and hit Subscribe</span>
          <span class="lang-zh">在下方輸入你的 email，按「訂閱」</span></span></li>
        <li id="step2"><b>2</b><span>
          <span class="lang-en">Open the verification email from Cloudflare (check spam too) and click <i>“Verify email address”</i></span>
          <span class="lang-zh">收一封 Cloudflare 寄來的驗證信（也檢查垃圾郵件），點信中的 <i>「Verify email address」</i></span></span></li>
        <li id="step3"><b>3</b><span>
          <span class="lang-en">Done — new announcements arrive automatically</span>
          <span class="lang-zh">完成 — 之後有新公告就會自動寄給你</span></span></li>
      </ol>
      <form id="subForm" class="sub-form">
        <input type="email" id="subEmail" required
          placeholder="you@example.com" autocomplete="email">
        <button type="submit" class="sub-btn" id="subBtn">
          <span class="lang-en">Subscribe</span><span class="lang-zh">訂閱</span></button>
      </form>
      <p class="sub-msg" id="subMsg"></p>
    </section>
  </div>

  <footer>
    <span class="lang-en">Source: <a href="https://www.ahs.nccu.edu.tw" target="_blank">The Affiliated High School of National Chengchi University</a> · hourly cron · <span id="cdEn">refreshes in <span class="mono">120</span>s</span></span>
    <span class="lang-zh">資料來源：<a href="https://www.ahs.nccu.edu.tw" target="_blank">國立政治大學附屬高級中學</a> · 每小時整點檢查 · <span id="cdZh"><span class="mono">120</span> 秒後自動更新</span></span>
  </footer>
</div>

<script>
const DATA = ${data};
const html = document.documentElement;

// 主題／語言偏好
const savedTheme = localStorage.getItem("theme") ||
  (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
const savedLang = localStorage.getItem("lang") || "en";
setTheme(savedTheme); setLang(savedLang);

function setTheme(t){ html.dataset.theme=t; localStorage.setItem("theme",t);
  document.getElementById("themeBtn").textContent = t==="dark"?"☀":"☾"; }
function setLang(l){ html.dataset.lang=l; html.lang = l==="zh"?"zh-TW":"en";
  localStorage.setItem("lang",l);
  document.getElementById("langBtn").textContent = l==="zh"?"EN":"中文"; render(); }
document.getElementById("themeBtn").onclick=()=>setTheme(html.dataset.theme==="dark"?"light":"dark");
document.getElementById("langBtn").onclick=()=>setLang(html.dataset.lang==="zh"?"en":"zh");

function ago(iso,lang){
  if(!iso) return "—";
  const s=(Date.now()-new Date(iso))/1e3;
  const zh=lang==="zh";
  if(s<90) return zh?"剛剛":"just now";
  if(s<3600) return Math.round(s/60)+(zh?" 分鐘前":" min ago");
  if(s<86400) return Math.round(s/3600)+(zh?" 小時前":" h ago");
  return Math.round(s/86400)+(zh?" 天前":" d ago");
}
function abs(iso,lang){
  if(!iso) return "";
  return new Date(iso).toLocaleString(lang==="zh"?"zh-TW":"en-US",
    {timeZone:"Asia/Taipei",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
}

function render(){
  const l=html.dataset.lang;
  lastRun.textContent=ago(DATA.lastRunAt,l); lastRunAbs.textContent=abs(DATA.lastRunAt,l);
  lastSent.textContent=ago(DATA.lastSentAt,l); lastSentAbs.textContent=abs(DATA.lastSentAt,l);
  document.querySelectorAll("time[datetime]").forEach(t=>t.textContent=abs(t.dateTime,l));
  // 14 天寄信長條圖
  const days=[...Array(14)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-13+i);return d;});
  const key=d=>d.toLocaleDateString("sv",{timeZone:"Asia/Taipei"});
  const counts={}; DATA.sentDates.forEach(iso=>{const k=key(new Date(iso));counts[k]=(counts[k]||0)+1;});
  const max=Math.max(1,...Object.values(counts));
  bars.innerHTML=days.map(d=>{const c=counts[key(d)]||0;
    const label=key(d).slice(5).replace("-","/")+" · "+c+(l==="zh"?" 封":" sent");
    return '<div class="b'+(c?"":" zero")+'" style="height:'+(c?Math.max(14,c/max*100):3)+'%" data-tip="'+label+'"></div>';
  }).join("");
  barsFrom.textContent=key(days[0]).slice(5).replace("-","/");
  barsTo.textContent=(l==="zh"?"今天":"today");
}
setInterval(render,30e3);

// 訂閱表單
const MSGS = {
  pending_verify: {en:"📬 Almost done! We've triggered a verification email from Cloudflare — open your inbox (check spam too) and click “Verify email address” to start receiving announcements.", zh:"📬 快完成了！系統已請 Cloudflare 寄出驗證信 — 請到信箱（垃圾郵件也看一下）點「Verify email address」，完成後就會開始收到公告通知。", good:true},
  resubscribed: {en:"Subscribed! You're all set.", zh:"訂閱成功！", good:true},
  already: {en:"This address is already subscribed.", zh:"這個信箱已經在名單裡了。", good:true},
  invalid_email: {en:"That doesn't look like a valid email.", zh:"這看起來不是有效的 email。", good:false},
  cf_error: {en:"Subscription failed, please try again later.", zh:"訂閱失敗，請稍後再試。", good:false},
  network: {en:"Network error, please try again.", zh:"網路錯誤，請再試一次。", good:false},
};
subForm.onsubmit = async (ev) => {
  ev.preventDefault();
  const btn=document.getElementById("subBtn"), msg=document.getElementById("subMsg");
  btn.disabled=true; msg.className="sub-msg"; msg.textContent="…";
  let code="network";
  try{
    const r=await fetch("/api/subscribe",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:document.getElementById("subEmail").value})});
    code=(await r.json()).code||"cf_error";
  }catch{}
  const m=MSGS[code]||MSGS.cf_error;
  msg.textContent=html.dataset.lang==="zh"?m.zh:m.en;
  msg.className="sub-msg "+(m.good?"good":"bad");
  // 訂閱成功 → 高亮「第 2 步：收驗證信」
  document.querySelectorAll(".sub-steps li").forEach(li=>li.classList.remove("hot"));
  if(code==="pending_verify") document.getElementById("step2").classList.add("hot");
  if(m.good) document.getElementById("subEmail").value="";
  btn.disabled=false;
};

// 自動重新整理（歸零後顯示「自動更新中…」直到頁面重載完成，不會出現負數）
let cdv=120, refreshing=false;
setInterval(()=>{
  if(refreshing) return;
  cdv--;
  const en=document.getElementById("cdEn"), zh=document.getElementById("cdZh");
  if(cdv<=0){
    refreshing=true;
    en.textContent="refreshing…";
    zh.textContent="自動更新中…";
    location.reload();
    return;
  }
  en.innerHTML='refreshes in <span class="mono">'+cdv+'</span>s';
  zh.innerHTML='<span class="mono">'+cdv+'</span> 秒後自動更新';
},1e3);
</script>
</body>
</html>`;
}
