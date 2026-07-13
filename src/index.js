// 政大附中 (ahs.nccu.edu.tw) 公告追蹤器
// 每小時抓五個公佈欄的新公告（標題 + 內文 + 附件連結），一則新公告寄一封 email。
// 用全站共用的 nid（newsId，遞增流水號）記錄上次發到哪裡，避免漏發。

import { EmailMessage } from "cloudflare:email";
import { createMimeMessage } from "mimetext";
import { renderDashboard } from "./dashboard.js";
import { renderEmail, renderResultPage } from "./email-template.js";
import { OG_PNG_B64 } from "./og-image.js";

const SITE = "https://ann.ahsnccu.pg72.tw";

const BASE = "https://www.ahs.nccu.edu.tw/ischool/widget/site_news/";
const ROOT = "https://www.ahs.nccu.edu.tw/ischool/";

const WIDGETS = [
  { uid: "WID_0_2_55ae02d68853299d86d2955bea3b3314a2651d4b", board: "消息公告" },
  { uid: "WID_0_2_f149ac6b4fe819faf022de7c56a3ded3f684967a", board: "活動訊息" },
  { uid: "WID_0_2_15d9e99f42207b3e45a12d95bee031d978815961", board: "榮譽榜" },
  { uid: "WID_0_2_b8795a765396d6508eb8dd9f09d6d3520ee93b14", board: "國際交流" },
  { uid: "WID_0_2_421dec7df6566826ed991eb41757cc8b69fb1743", board: "教務研習" },
];

const PAGE_ROWS = 30; // 每頁筆數
const MAX_PAGES = 5; // 整頁都是新公告時最多往後翻幾頁
const LAST_NID_KEY = "lastNid";

async function fetchListPage(uid, pageNum) {
  const body = new URLSearchParams({
    field: "time",
    order: "DESC",
    pageNum: String(pageNum),
    maxRows: String(PAGE_ROWS),
    keyword: "",
    uid,
    tf: "1",
    auth_type: "user",
  });
  const res = await fetch(BASE + "news_query_json.php", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`list ${uid} p${pageNum} HTTP ${res.status}`);
  const data = await res.json();
  return data.slice(1); // [0] 是分頁資訊
}

// 收集這個公佈欄裡 nid > lastNid 的所有公告；整頁都是新的就往後翻頁
async function collectNew(uid, lastNid) {
  const items = [];
  for (let p = 0; p < MAX_PAGES; p++) {
    const page = await fetchListPage(uid, p);
    if (page.length === 0) break;
    for (const n of page) {
      if (Number(n.newsId) > lastNid) items.push(n);
    }
    // 這一頁有出現舊公告（非置頂的都 <= lastNid）就不用再翻了
    const hasOld = page.some((n) => Number(n.newsId) <= lastNid && !n.top);
    if (hasOld || page.length < PAGE_ROWS) break;
  }
  return items;
}

async function fetchContent(uid, newsId) {
  const url = `${BASE}news_query_json_content.php?nid=${newsId}&dir=0&uid=${uid}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`content ${newsId} HTTP ${res.status}`);
  const data = await res.json();
  const item = data[0];
  if (!item || Number(item.rcode) !== 200) return null; // 需登入或不存在

  let content = item.content || "";
  try {
    content = decodeURIComponent(content);
  } catch {
    content = unescape(content);
  }

  let attachments = [];
  try {
    const files = JSON.parse(item.attachedfile || "[]");
    attachments = files
      .filter((f) => Array.isArray(f) && f.length >= 3)
      .map((f) => {
        const name = unescape(f[2]);
        const url =
          ROOT + "news/attached/" + newsId + "/" +
          encodeURIComponent(name).replace(/%20/g, "+");
        return { name, url };
      });
  } catch {}

  return {
    newsId,
    title: decodeEntities(item.title),
    time: item.time,
    unit: item.unit,
    issuer: item.issuer,
    content,
    attachments,
  };
}

// 標題常見 HTML 實體解碼（主旨會以純文字顯示，不解碼會出現 &mdash; 之類）
function decodeEntities(s) {
  return String(s ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip|middot|bull|lsquo|rsquo|ldquo|rdquo);/g,
      (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
        mdash: "—", ndash: "–", hellip: "…", middot: "·", bull: "•",
        lsquo: "'", rsquo: "'", ldquo: "“", rdquo: "”" }[e]));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

function viewUrl(newsId) {
  return `${ROOT}public/news_view/show.php?nid=${newsId}`;
}

async function sendEmail(env, to, subject, html, unsubUrl = null, files = []) {
  const msg = createMimeMessage();
  msg.setSender({ name: env.MAIL_FROM_NAME, addr: env.MAIL_FROM });
  msg.setRecipient(to);
  msg.setSubject(subject);
  if (unsubUrl) {
    // RFC 8058 一鍵取消訂閱：Gmail/Yahoo 會在信件頂部顯示原生「取消訂閱」按鈕，
    // 按下後對 unsubUrl 發 POST（body: List-Unsubscribe=One-Click）
    msg.setHeader("List-Unsubscribe", `<${unsubUrl}>`);
    msg.setHeader("List-Unsubscribe-Post", "List-Unsubscribe=One-Click");
  }
  msg.addMessage({ contentType: "text/html", data: html });
  for (const f of files)
    msg.addAttachment({
      filename: f.name,
      contentType: f.contentType,
      data: f.b64,
    });
  await env.MAILER.send(new EmailMessage(env.MAIL_FROM, to, msg.asRaw()));
}

// ── 附件：下載 → R2 永久備份 → 準備夾檔 ─────────────────
const ATTACH_FILE_MAX = 10 * 1024 * 1024; // 單檔超過 10MB 不夾檔（仍備份、給連結）
const ATTACH_TOTAL_MAX = 15 * 1024 * 1024; // 夾檔總量上限（信件上限 25MB，留餘裕）

function b64FromBuffer(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

function archiveUrl(nid, name) {
  return `${SITE}/files/${nid}/${encodeURIComponent(name)}`;
}

// 回傳 { files: 可夾檔清單, attachments: 補上 archived 連結的附件資訊 }
async function prepareAttachments(env, detail) {
  const files = [];
  let total = 0;
  for (const a of detail.attachments) {
    try {
      const res = await fetch(a.url);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const contentType =
        res.headers.get("content-type") || "application/octet-stream";
      // 學校端壞連結會回傳一小段 HTML 錯誤頁 → 不夾檔也不備份，保留原始連結
      if (/text\/html/i.test(contentType) && !/\.html?$/i.test(a.name)) continue;
      // 永久備份到 R2（冪等：同 key 覆寫無妨）
      await env.FILES.put(`${detail.newsId}/${a.name}`, buf, {
        httpMetadata: { contentType },
      });
      a.archived = archiveUrl(detail.newsId, a.name);
      a.size = buf.byteLength;
      if (buf.byteLength <= ATTACH_FILE_MAX && total + buf.byteLength <= ATTACH_TOTAL_MAX) {
        total += buf.byteLength;
        files.push({ name: a.name, contentType, b64: b64FromBuffer(buf) });
        a.attached = true;
      }
    } catch {
      // 下載失敗 → 信中仍保留原始連結
    }
  }
  return files;
}

// ── 訂閱者 ──────────────────────────────────────────
const SUBS_KEY = "subs";

function unsubUrlFor(sub) {
  return `${SITE}/unsub?e=${encodeURIComponent(sub.email)}&t=${sub.token}`;
}

async function cfApi(env, method, path, body) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.CF_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

// 廣播一則公告：站長必成功（控制進度），訂閱者盡力而為（未驗證者跳過）
async function broadcast(env, subject, detail, subs) {
  const view = viewUrl(detail.newsId);
  const files = await prepareAttachments(env, detail); // 也會補上 a.archived 連結
  const html = renderEmail({ n: detail, viewUrl: view, dashboardUrl: SITE, unsubUrl: null });
  // Email Workers 偶發 "Network connection lost"（傳輸大附件後尤其常見）→ 重試最多 3 次
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      await sendEmail(env, env.MAIL_TO, subject, html, null, files);
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  const failed = [];
  for (const s of subs) {
    if (s.email === env.MAIL_TO) continue;
    const unsub = unsubUrlFor(s);
    try {
      await sendEmail(
        env,
        s.email,
        subject,
        renderEmail({ n: detail, viewUrl: view, dashboardUrl: SITE, unsubUrl: unsub }),
        unsub,
        files
      );
    } catch {
      failed.push(s.email); // 多半是尚未完成 Cloudflare 驗證
    }
  }
  return failed;
}

const STATS_KEY = "stats";
const SENT_LOG_KEY = "sentLog";

async function loadJson(env, key, fallback) {
  try {
    const v = await env.SEEN.get(key);
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

async function check(env, { seedOnly = false } = {}) {
  const summary = [];
  const stored = await env.SEEN.get(LAST_NID_KEY);
  const lastNid = stored === null ? -1 : Number(stored);
  const firstRun = stored === null;

  // 收集各公佈欄的新公告，nid 相同者去重（保留先出現的公佈欄分類）
  const byNid = new Map();
  for (const { uid, board } of WIDGETS) {
    try {
      const items = await collectNew(uid, lastNid);
      for (const n of items) {
        if (!byNid.has(n.newsId)) byNid.set(n.newsId, { ...n, uid, board });
      }
      summary.push(`${board}: ${items.length} new`);
    } catch (e) {
      summary.push(`${board}: list error ${e.message}`);
    }
  }

  // 依 nid 由小到大，一則寄一封
  const fresh = [...byNid.values()].sort(
    (a, b) => Number(a.newsId) - Number(b.newsId)
  );

  let sent = 0;
  let maxSent = lastNid;
  const sentItems = [];
  const subs = fresh.length ? await loadJson(env, SUBS_KEY, []) : [];

  for (const n of fresh) {
    if (firstRun || seedOnly) {
      maxSent = Math.max(maxSent, Number(n.newsId));
      continue;
    }
    try {
      let detail = await fetchContent(n.uid, n.newsId);
      detail = detail || {
        newsId: n.newsId,
        title: decodeEntities(n.title),
        time: n.time,
        unit: n.unit_name,
        issuer: n.name,
        content: "（此公告需登入才能查看內文）",
        attachments: [],
      };
      detail.board = n.board;
      await broadcast(
        env,
        `【政大附中 ${n.board}】${detail.title}`,
        detail,
        subs
      );
      sent++;
      sentItems.push({
        nid: n.newsId,
        title: detail.title,
        board: n.board,
        unit: detail.unit || "",
        at: new Date().toISOString(),
      });
      // 每寄成功一封就推進進度，中途失敗下次會從失敗那則繼續
      maxSent = Math.max(maxSent, Number(n.newsId));
      await env.SEEN.put(LAST_NID_KEY, String(maxSent));
    } catch (e) {
      summary.push(`${n.newsId}: send error ${e.message}`);
      break; // 保持順序，下次從這則重來
    }
  }

  if ((firstRun || seedOnly) && maxSent > lastNid) {
    await env.SEEN.put(LAST_NID_KEY, String(maxSent));
  }

  // 更新統計與寄信記錄
  const stats = await loadJson(env, STATS_KEY, {
    totalSent: 0,
    totalRuns: 0,
    lastRunAt: null,
    lastSentAt: null,
    lastError: null,
  });
  stats.totalRuns++;
  stats.totalSent += sent;
  stats.lastRunAt = new Date().toISOString();
  if (sent > 0) stats.lastSentAt = stats.lastRunAt;
  const err = summary.find((s) => s.includes("error"));
  stats.lastError = err ? `${stats.lastRunAt} ${err}` : stats.lastError;
  await env.SEEN.put(STATS_KEY, JSON.stringify(stats));

  if (sentItems.length > 0) {
    const log = await loadJson(env, SENT_LOG_KEY, []);
    log.unshift(...sentItems.reverse());
    await env.SEEN.put(SENT_LOG_KEY, JSON.stringify(log.slice(0, 100)));
  }

  return { lastNid, newLastNid: maxSent, sent, summary };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(check(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    // 手動觸發： /run?key=TRIGGER_KEY （加 &seed=1 只記錄進度不寄信）
    if (url.pathname === "/run") {
      if (url.searchParams.get("key") !== env.TRIGGER_KEY)
        return new Response("forbidden", { status: 403 });
      const result = await check(env, {
        seedOnly: url.searchParams.get("seed") === "1",
      });
      return Response.json(result);
    }
    // 重寄指定公告（只寄站長，不動進度）： /retest?nid=<nid>&key=TRIGGER_KEY
    if (url.pathname === "/retest") {
      if (url.searchParams.get("key") !== env.TRIGGER_KEY)
        return new Response("forbidden", { status: 403 });
      const nid = url.searchParams.get("nid");
      const detail = await fetchContent(WIDGETS[0].uid, nid);
      if (!detail) return new Response("not found or login required", { status: 404 });
      detail.board = "消息公告";
      const files = await prepareAttachments(env, detail);
      await sendEmail(
        env,
        env.MAIL_TO,
        `【政大附中 消息公告】${detail.title}`,
        renderEmail({ n: detail, viewUrl: viewUrl(nid), dashboardUrl: SITE, unsubUrl: null }),
        null,
        files
      );
      return Response.json({
        sent: 1,
        attached: files.map((f) => f.name),
        archived: detail.attachments.map((a) => a.archived || null),
      });
    }

    // 測試寄信： /test?key=TRIGGER_KEY
    if (url.pathname === "/test") {
      if (url.searchParams.get("key") !== env.TRIGGER_KEY)
        return new Response("forbidden", { status: 403 });
      try {
        await sendEmail(
          env,
          env.MAIL_TO,
          "【政大附中 消息公告】測試信",
          renderEmail({
            n: {
              newsId: "0",
              title: "測試信 — 系統運作正常",
              board: "消息公告",
              unit: "AHSNCCU Announce Monitor",
              issuer: "",
              time: new Date().toISOString().slice(0, 16).replace("T", " "),
              content:
                "<p>公告追蹤器運作正常，這是一封測試信。</p><p style='color:#93a0ba'>（下方的取消訂閱區塊為預覽示範，訂閱者收到的信會長這樣；您是站長，實際通知信不含此區塊。）</p>",
              attachments: [],
            },
            viewUrl: SITE,
            dashboardUrl: SITE,
            unsubUrl: `${SITE}/unsub?e=demo%40example.com&t=demo`,
          }),
          `${SITE}/unsub?e=demo%40example.com&t=demo` // 預覽信也帶 RFC 8058 標頭
        );
        return new Response("sent");
      } catch (e) {
        return new Response("send failed: " + e.message, { status: 500 });
      }
    }
    // 訂閱： POST /api/subscribe {email}
    if (url.pathname === "/api/subscribe" && request.method === "POST") {
      let email;
      try {
        email = String((await request.json()).email || "").trim().toLowerCase();
      } catch {
        return Response.json({ ok: false, code: "bad_request" }, { status: 400 });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
        return Response.json({ ok: false, code: "invalid_email" }, { status: 400 });

      const subs = await loadJson(env, SUBS_KEY, []);
      if (subs.some((s) => s.email === email) || email === env.MAIL_TO)
        return Response.json({ ok: true, code: "already" });

      // 在 Cloudflare Email Routing 建立目的地地址 → 對方會收到 Cloudflare 驗證信
      const r = await cfApi(env, "POST", `/accounts/${env.CF_ACCOUNT_ID}/email/routing/addresses`, { email });
      const already = r.errors?.some((e) => e.code === 2008 || /exist/i.test(e.message || ""));
      if (!r.success && !already)
        return Response.json({ ok: false, code: "cf_error", detail: r.errors?.[0]?.message }, { status: 502 });

      subs.push({
        email,
        token: crypto.randomUUID().replaceAll("-", ""),
        addrId: r.result?.id || null,
        at: new Date().toISOString(),
      });
      await env.SEEN.put(SUBS_KEY, JSON.stringify(subs));
      return Response.json({ ok: true, code: already ? "resubscribed" : "pending_verify" });
    }

    // 取消訂閱： GET（信內連結）或 POST（Gmail 一鍵取消訂閱）/unsub?e=<email>&t=<token>
    if (url.pathname === "/unsub") {
      const oneClick = request.method === "POST";
      const email = (url.searchParams.get("e") || "").trim().toLowerCase();
      const token = url.searchParams.get("t") || "";
      const subs = await loadJson(env, SUBS_KEY, []);
      const sub = subs.find((s) => s.email === email && s.token === token);
      const page = (opts) =>
        oneClick
          ? new Response(opts.ok ? "unsubscribed" : "invalid", {
              status: opts.ok ? 200 : 400,
            })
          : new Response(renderResultPage(opts), {
              headers: { "Content-Type": "text/html; charset=utf-8" },
              status: opts.ok ? 200 : 400,
            });
      if (!sub && oneClick) return new Response("unsubscribed", { status: 200 }); // 冪等
      if (!sub)
        return page({
          ok: false,
          titleZh: "連結無效",
          titleEn: "Invalid link",
          bodyZh: "這個取消訂閱連結無效或已經使用過了。",
          bodyEn: "This unsubscribe link is invalid or has already been used.",
        });
      await env.SEEN.put(SUBS_KEY, JSON.stringify(subs.filter((s) => s !== sub)));
      if (sub.addrId)
        await cfApi(env, "DELETE", `/accounts/${env.CF_ACCOUNT_ID}/email/routing/addresses/${sub.addrId}`).catch(() => {});
      return page({
        ok: true,
        titleZh: "已取消訂閱",
        titleEn: "Unsubscribed",
        bodyZh: `${email} 已從通知名單移除，不會再收到公告信。`,
        bodyEn: "You have been removed from the notification list.",
      });
    }

    // 附件永久備份： GET /files/<nid>/<檔名>
    if (url.pathname.startsWith("/files/")) {
      const key = decodeURIComponent(url.pathname.slice("/files/".length));
      const obj = await env.FILES.get(key);
      if (!obj) return new Response("not found", { status: 404 });
      return new Response(obj.body, {
        headers: {
          "Content-Type":
            obj.httpMetadata?.contentType || "application/octet-stream",
          "Cache-Control": "public, max-age=31536000, immutable",
          "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(key.split("/").pop())}`,
        },
      });
    }

    // OG 預覽圖
    if (url.pathname === "/og.png") {
      const bytes = Uint8Array.from(atob(OG_PNG_B64), (c) => c.charCodeAt(0));
      return new Response(bytes, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }
    // 儀表板
    if (url.pathname === "/") {
      const [subs, stats, lastNid, sentLog, ...boardLists] = await Promise.all([
        loadJson(env, SUBS_KEY, []),
        loadJson(env, STATS_KEY, {
          totalSent: 0,
          totalRuns: 0,
          lastRunAt: null,
          lastSentAt: null,
        }),
        env.SEEN.get(LAST_NID_KEY),
        loadJson(env, SENT_LOG_KEY, []),
        ...WIDGETS.map(({ uid, board }) =>
          fetchListPage(uid, 0)
            .then((items) => ({ board, items: items.slice(0, 5) }))
            .catch((e) => ({ board, items: [], error: e.message }))
        ),
      ]);
      const html = renderDashboard({
        stats,
        lastNid: lastNid ?? "—",
        sentLog,
        boards: boardLists,
        viewUrl,
        subsCount: subs.length,
      });
      return new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    return new Response("ahsnccu-ann worker OK");
  },
};
