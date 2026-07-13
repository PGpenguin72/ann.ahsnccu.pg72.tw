// Email HTML 模板 — 與儀表板同風格（深色頂欄 + 卡片 + 等寬字 NID）
const BOARD_META = {
  消息公告: { en: "Announcements", color: "#3b82f6" },
  活動訊息: { en: "Events", color: "#10b981" },
  榮譽榜: { en: "Honor Roll", color: "#f59e0b" },
  國際交流: { en: "International", color: "#a855f7" },
  教務研習: { en: "Workshops", color: "#ef4444" },
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

export function renderEmail({ n, viewUrl, dashboardUrl, unsubUrl }) {
  const meta = BOARD_META[n.board] || { en: n.board, color: "#64748b" };

  const fmtSize = (b) =>
    b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";

  const attRows = n.attachments?.length
    ? `<tr><td style="padding:14px 24px 4px">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#7787a8;margin-bottom:8px">附件 · Attachments</div>
        ${n.attachments
          .map((a) => {
            const badge = a.attached
              ? `<span style="background:#e7f7f1;color:#0ca678;font-size:11px;font-weight:600;padding:1px 8px;border-radius:999px">已附於信件</span>`
              : a.archived
                ? `<span style="background:#fdf1e2;color:#c47a1d;font-size:11px;font-weight:600;padding:1px 8px;border-radius:999px">檔案過大 · 請點連結下載</span>`
                : `<span style="background:#f1f3f9;color:#93a0ba;font-size:11px;font-weight:600;padding:1px 8px;border-radius:999px">僅原始連結</span>`;
            return `<div style="margin:6px 0;font-size:14px">
              <a href="${a.archived || a.url}" style="color:#2563eb;text-decoration:none">📎 ${esc(a.name)}</a> ${badge}
              <span style="color:#93a0ba;font-size:12px">${a.size ? " · " + fmtSize(a.size) : ""} · <a href="${a.url}" style="color:#93a0ba">學校原始連結</a></span>
            </div>`;
          })
          .join("")}
        <div style="color:#93a0ba;font-size:11.5px;margin-top:6px">附件連結為本站永久備份，不受學校網站檔案異動影響。</div>
      </td></tr>`
    : "";

  // 取消訂閱說明（僅訂閱者信件顯示；跟頁尾其他文字同樣式，低調不搶版面）
  const unsubBlock = unsubUrl
    ? `<div style="margin:0">您會收到這封郵件，是因為訂閱了「AHSNCCU 公告監控中心」— 不想再收到？<a href="${unsubUrl}" style="color:#5d6b89;text-decoration:underline">點此取消訂閱</a>（立即生效）。</div>`
    : "";

  return `<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#eef1f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang TC','Noto Sans TC',sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f8;padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">

  <!-- 頂欄（淺色） -->
  <tr><td style="background:#ffffff;border:1px solid #dde4f0;border-bottom:1px solid #eef1f8;border-radius:14px 14px 0 0;padding:16px 24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="color:#16233f;font-size:15px;font-weight:800;letter-spacing:1px">
        📡 AHSNCCU 公告監控中心
        <span style="display:block;color:#5d6b89;font-size:10px;font-weight:600;letter-spacing:3px;margin-top:2px">ANNOUNCE MONITOR</span>
      </td>
      <td align="right">
        <span style="display:inline-block;background:${meta.color}22;color:${meta.color};font-size:11px;font-weight:700;padding:4px 12px;border-radius:999px;border:1px solid ${meta.color}55">${esc(n.board)} · ${esc(meta.en)}</span>
      </td>
    </tr></table>
  </td></tr>

  <!-- 內容卡 -->
  <tr><td style="background:#ffffff;border:1px solid #dde4f0;border-top:none;border-radius:0 0 14px 14px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="padding:22px 24px 0">
        <a href="${viewUrl}" style="color:#16233f;text-decoration:none">
          <span style="font-size:19px;font-weight:800;line-height:1.45">${esc(n.title)}</span>
        </a>
        <div style="color:#93a0ba;font-size:12.5px;margin-top:8px;font-family:Menlo,Consolas,monospace">
          #${esc(n.newsId)} · ${esc(n.unit || "")}${n.issuer ? " · " + esc(n.issuer) : ""} · ${esc(n.time || "")}
        </div>
      </td></tr>
      <tr><td style="padding:16px 24px 0">
        <div style="border-top:1px solid #eef1f8"></div>
      </td></tr>
      <tr><td style="padding:16px 24px 0;color:#16233f;font-size:15px;line-height:1.75">
        ${n.content}
      </td></tr>
      ${attRows}
      <tr><td style="padding:22px 24px 26px">
        <a href="${viewUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:13.5px;font-weight:700;padding:10px 20px;border-radius:9px;text-decoration:none">在網站上查看 →</a>
        <a href="${dashboardUrl}" style="display:inline-block;color:#5d6b89;font-size:13.5px;font-weight:600;padding:10px 14px;text-decoration:none">監控儀表板</a>
      </td></tr>
    </table>
  </td></tr>

  <!-- 頁尾（每行獨立 div、置中，避免行內空白被當縮排） -->
  <tr><td align="center" style="padding:16px 10px;text-align:center;color:#93a0ba;font-size:11.5px;line-height:1.8">${unsubBlock}<div style="margin:0"><a href="${dashboardUrl}" style="color:#93a0ba;text-decoration:underline">ann.ahsnccu.pg72.tw</a> · 每小時自動檢查 · 資料來源：<a href="https://www.ahs.nccu.edu.tw" style="color:#93a0ba;text-decoration:underline">國立政治大學附屬高級中學</a></div></td></tr>

</table>
</td></tr>
</table>
</body></html>`;
}

// 訂閱/取消訂閱結果頁（與儀表板同風格的小頁面）
export function renderResultPage({ ok, titleZh, titleEn, bodyZh, bodyEn }) {
  const color = ok ? "#22d3ae" : "#fb7185";
  return `<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titleEn)} — AHSNCCU Announce Monitor</title></head>
<body style="margin:0;background:#05070d;color:#e2e8f5;font-family:-apple-system,'PingFang TC','Noto Sans TC',sans-serif;
  display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box">
<div style="max-width:460px;width:100%;background:#0d1424;border:1px solid #1c2947;border-radius:14px;padding:34px 32px;text-align:center">
  <div style="width:54px;height:54px;border-radius:50%;background:${color}1a;border:1px solid ${color}55;display:inline-grid;place-items:center;font-size:24px;margin-bottom:18px">${ok ? "✓" : "✕"}</div>
  <h1 style="margin:0 0 6px;font-size:20px">${esc(titleZh)}</h1>
  <div style="color:#7787a8;font-size:13px;margin-bottom:14px">${esc(titleEn)}</div>
  <p style="color:#a9b6d4;font-size:14px;line-height:1.7;margin:0 0 6px">${bodyZh}</p>
  <p style="color:#7787a8;font-size:12.5px;line-height:1.7;margin:0 0 22px">${bodyEn}</p>
  <a href="https://ann.ahsnccu.pg72.tw/" style="display:inline-block;background:#5b9dff;color:#05070d;font-weight:700;font-size:13.5px;padding:10px 22px;border-radius:9px;text-decoration:none">← Dashboard</a>
</div>
</body></html>`;
}
