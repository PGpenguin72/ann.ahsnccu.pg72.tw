# AGENT.md — AI 代理工作指南

> 給接手這個專案的 AI 代理（Claude Code 等）的完整脈絡。人類讀者請看 [README.md](README.md)。
> 專案由 [PGpenguin72](https://pg72.tw) 提出需求、由 Claude 實作。修改時保持這個分工的精神：先理解需求，動手前確認影響範圍。

## 這是什麼

Cloudflare Worker（名稱 `ahsnccu-ann`），追蹤政大附中網站公告並寄 email 通知，含公開訂閱與監控儀表板。

- 正式網址：`https://ann.ahsnccu.pg72.tw`（custom domain）＋ `https://ahsnccu-ann.<subdomain>.workers.dev`
- Cron：`0 * * * *`（每小時整點，UTC 無關緊要，整點即可）
- 語言：JavaScript（ES Modules），無框架、無打包工具，唯一依賴 `mimetext`（組 MIME 信件）

## 檔案地圖

| 檔案 | 職責 | 改動頻率 |
|---|---|---|
| `src/index.js` | 抓取／進度比對／廣播寄信／訂閱與取消訂閱 API／路由 | 高 |
| `src/dashboard.js` | 儀表板整頁 HTML＋CSS＋前端 JS（單一 template string） | 高 |
| `src/email-template.js` | 通知信 HTML＋訂閱結果頁 | 中 |
| `src/og-image.js` | OG 圖 base64（機器產生，**不要手改**，重產流程見下） | 低 |
| `wrangler.toml` | 綁定與設定 | 低 |

## 核心資料模型（Workers KV，binding `SEEN`）

| Key | 型別 | 說明 |
|---|---|---|
| `lastNid` | string(number) | 進度游標。nid 是**全站所有公佈欄共用**的遞增流水號；只寄 `nid > lastNid` 的公告 |
| `stats` | JSON | `{totalSent, totalRuns, lastRunAt, lastSentAt, lastError}` |
| `sentLog` | JSON array | 最近 100 筆已寄公告 `{nid,title,board,unit,at}`，新的在前 |
| `subs` | JSON array | 訂閱者 `{email, token, addrId, at}`；`token` 用於取消訂閱連結 |

另有 **R2 bucket `ahsnccu-ann-files`**（binding `FILES`）：附件永久備份，key 格式 `<nid>/<檔名>`，由 `GET /files/<nid>/<檔名>` 對外供檔。

## 上游 API（學校網站，無需認證）

```
POST https://www.ahs.nccu.edu.tw/ischool/widget/site_news/news_query_json.php
  body: field=time&order=DESC&pageNum=0&maxRows=30&keyword=&uid=<WIDGET_UID>&tf=1&auth_type=user
  → [ {分頁資訊}, {newsId,title,time,unit_name,name,top,...}, ... ]   ← 第 0 筆是分頁資訊，要 slice(1)

GET https://www.ahs.nccu.edu.tw/ischool/widget/site_news/news_query_json_content.php?nid=<nid>&dir=0&uid=<WIDGET_UID>
  → [{rcode, title, content(encodeURIComponent 過的 HTML), attachedfile(JSON 字串), unit, issuer, time, ...}]
  rcode 401 = 需登入（只寄標題）；content 要 decodeURIComponent（失敗 fallback unescape）
  附件下載網址 = /ischool/news/attached/<nid>/<encodeURIComponent(檔名) 且 %20→+>
```

追蹤的 5 個公佈欄 uid 與中文分類寫在 `index.js` 的 `WIDGETS`；顯示用中英名稱與顏色在 `dashboard.js`／`email-template.js` 的 `BOARD_META`（三處要同步）。

## 關鍵設計決策（違反會出 bug）

1. **進度推進與站長寄信綁定**：`broadcast()` 先寄 `MAIL_TO`（站長），成功才 `lastNid = max(...)` 並立即寫 KV；訂閱者寄送是 best-effort（未驗證會 throw，忽略即可）。不要把訂閱者失敗當成整體失敗。
2. **寄信順序**：新公告依 nid 由小到大寄，中途失敗 `break`（下次從失敗那則續傳）。
3. **Email Workers 限制**：`send_email` binding 只能寄給 Email Routing 的**已驗證目的地地址**。訂閱流程靠 Cloudflare API 建地址觸發官方驗證信（`POST /accounts/{CF_ACCOUNT_ID}/email/routing/addresses`，需 secret `CF_API_TOKEN`，權限 Email Routing Addresses: Edit）。
3b. **取消訂閱遵循 [RFC 8058](https://datatracker.ietf.org/doc/html/rfc8058) ＋ [RFC 2369](https://datatracker.ietf.org/doc/html/rfc2369)**：訂閱者信件帶 `List-Unsubscribe: <url>` 與 `List-Unsubscribe-Post: List-Unsubscribe=One-Click` 兩個標頭（`sendEmail()`），Gmail 的原生按鈕會對 `/unsub` 發 POST（處理需冪等、回 2xx）；GET 同網址則給人看的確認頁。站長（`MAIL_TO`）的信不帶取消訂閱。
4. **標題要過 `decodeEntities()`**：上游標題含 `&mdash;` 等 HTML 實體，主旨與純文字處必須先解碼（`index.js` 與 `dashboard.js` 各有一份實作）。
5. **儀表板 grid 用 `minmax(0,1fr)` ＋ `.card{min-width:0}`**：中文長標題不會自動斷行，少了這個會把欄位撐爆。
6. **雙語機制**：HTML 內成對 `<span class="lang-en">`／`<span class="lang-zh">`，CSS 依 `<html data-lang>` 顯示其一，預設英文；動態文字（相對時間、表單訊息）在前端 JS 依 `html.dataset.lang` 產生。新增文案時兩種語言都要寫。
7. **主題**：CSS 變數 ＋ `<html data-theme>`，深色為 `:root` 預設、淺色在 `[data-theme="light"]` 覆寫。新顏色一律走變數，不要寫死。

## 已知坑（前人踩過）

- **KV 最終一致性**：`wrangler kv key put` 後 Worker 可能要 ~60 秒才讀到新值，測試時要等或輪詢。
- **部署傳播**：`wrangler deploy` 後舊版本可能再服務 10–30 秒。
- **加 routes 會關掉 workers.dev**：`wrangler.toml` 必須保留 `workers_dev = true`。
- **多層子網域憑證**：`ann.ahsnccu.pg72.tw` 超出萬用憑證範圍，custom domain 首次部署會自動簽發專屬憑證，需等幾分鐘（期間 TLS handshake 失敗是正常的）。
- **zsh 的 `UID` 是唯讀變數**：測試腳本不要用 `UID` 當 shell 變數名。
- **附件 URL 對 HEAD 回 403**：GET 正常，驗證附件連結請用 GET。
- **刪除剛建立的目的地地址會被 Cloudflare 拒絕**（"created too recently"），取消訂閱時的刪除是 best-effort，失敗可忽略。
- **`/run` 沒有並發鎖**：短時間重複打 `/run`（例如輪詢）＋ KV 最終一致性 = 同一則公告重複寄信。cron 每小時單次執行沒有此問題；測試時打一次就好，不要用迴圈輪詢 /run。
- **學校附件壞連結會回傳 HTML 錯誤頁**：`prepareAttachments()` 已過濾（content-type 是 text/html 但檔名不是 .html → 跳過），移除此過濾會夾出假 PDF。
- **附件限制**：Email Workers 單封信上限 25MB；夾檔限制在 `ATTACH_FILE_MAX`（10MB/檔）與 `ATTACH_TOTAL_MAX`（15MB/封），超過的只備份到 R2 給連結。

## 常見任務手冊

```sh
# 部署
npx wrangler deploy

# 手動觸發 / 只建基準 / 測試信（TRIGGER_KEY 在 wrangler.toml）
curl "https://ann.ahsnccu.pg72.tw/run?key=<KEY>"
curl "https://ann.ahsnccu.pg72.tw/run?key=<KEY>&seed=1"
curl "https://ann.ahsnccu.pg72.tw/test?key=<KEY>"

# 測「重寄一封真信」：把 lastNid 倒退 1，等 KV 傳播（~60s），再打 /run
npx wrangler kv key put lastNid "<目前值-1>" --namespace-id 9acc1d50c9e945d4b5bf2ce218135510 --remote

# 即時日誌
npx wrangler tail ahsnccu-ann --format pretty
```

### 重產 OG 圖（改設計時）

1. 寫 1200×630 的 SVG（風格對齊儀表板：`#05070d` 底、網格、📡、mono 字）
2. `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --screenshot=og.png --window-size=1200,630 --hide-scrollbars file://.../og.svg`（**不要用 qlmanage**，比例會錯）
3. `python3 -c "import base64; ..."` 把 PNG 寫成 `src/og-image.js` 的 `OG_PNG_B64`

### 加追蹤新公佈欄

1. 從公佈欄網址取 `uid=WID_...` 參數
2. `index.js` `WIDGETS` 加一項（uid＋中文分類名）
3. `dashboard.js` 與 `email-template.js` 的 `BOARD_META` 加同名項（英文名＋顏色）

## 驗證清單（改完必做）

- [ ] `npx wrangler deploy` 成功、`curl` 首頁 200 且含預期字串
- [ ] 動到寄信 → 打 `/test` 並到站長信箱確認排版（Gmail 收件匣，非垃圾郵件）
- [ ] 動到儀表板 → 瀏覽器實測：深/淺色 × 中/英 × 桌面/手機（375px）
- [ ] 動到進度邏輯 → 用「lastNid 倒退法」跑一次真實寄信流程確認不重不漏
