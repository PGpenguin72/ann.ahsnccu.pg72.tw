# 📡 AHSNCCU Announce Monitor

政大附中（國立政治大學附屬高級中學）公告追蹤器 —— 一個跑在 Cloudflare Workers 上的無伺服器服務：每小時自動檢查學校網站五個公佈欄，有新公告就寄出設計過的 HTML email（標題＋完整內文＋附件連結），並提供一個監控風格的儀表板與公開訂閱功能。

**Live**：<https://ann.ahsnccu.pg72.tw>

> 💡 這個專案由 [PGpenguin72](https://pg72.tw) 提供想法與需求，由 [Claude](https://claude.com/claude-code)（Anthropic）實作完成。

## ✨ 功能

- **每小時自動追蹤**：cron 整點檢查 5 個公佈欄（消息公告／活動訊息／榮譽榜／國際交流／教務研習）
- **一則一封通知信**：與網站同視覺的 HTML email，含分類膠囊、內文、📎 附件連結、原文連結
- **公開訂閱**：任何人在儀表板輸入 email 即可訂閱，透過 Cloudflare 驗證信雙重確認（double opt-in）
- **標準化取消訂閱**：實作 [RFC 8058](https://datatracker.ietf.org/doc/html/rfc8058)（One-Click Unsubscribe）與 [RFC 2369](https://datatracker.ietf.org/doc/html/rfc2369)（`List-Unsubscribe` 標頭）— Gmail／Yahoo 會在信件頂端顯示原生「取消訂閱」按鈕，按下即對本服務發 POST 完成退訂；信件頁尾另有電子報式說明區塊與取消訂閱按鈕，退訂立即生效
- **監控儀表板**：狀態燈、進度 NID、寄信統計、14 天活動圖、寄信記錄、五個公佈欄即時內容；深／淺色主題、中／英雙語（預設英文）、RWD、自動刷新
- **不漏發**：以全站遞增流水號（nid）記錄進度，每寄成功一封即推進；整頁都是新公告時自動翻頁補抓
- **附件夾檔＋永久備份**：附件直接夾進信裡（單檔 ≤10MB、總量 ≤15MB），同時備份到 R2 並提供永久連結（`/files/<nid>/<檔名>`），學校刪檔也不怕
- **零第三方服務**：寄信用 Cloudflare Email Workers，不需 Resend/SendGrid 等外部服務

## 🏗 架構

```mermaid
flowchart LR
    subgraph School["🏫 ahs.nccu.edu.tw"]
        LIST["news_query_json.php<br/>(公告列表 API)"]
        CONTENT["news_query_json_content.php<br/>(內文＋附件 API)"]
    end

    subgraph CF["☁️ Cloudflare"]
        subgraph Worker["Worker: ahsnccu-ann"]
            CRON["⏰ Cron<br/>0 * * * *"]
            CHECK["check()<br/>比對 lastNid"]
            DASH["GET /<br/>儀表板"]
            SUB["POST /api/subscribe"]
            UNSUB["GET /unsub"]
        end
        KV[("Workers KV<br/>lastNid · stats<br/>sentLog · subs")]
        MAILER["Email Workers<br/>send_email binding"]
        ROUTING["Email Routing API<br/>(訂閱者驗證)"]
    end

    OWNER["👤 站長信箱"]
    SUBS["👥 訂閱者"]
    VISITOR["🌐 訪客<br/>ann.ahsnccu.pg72.tw"]

    CRON --> CHECK
    CHECK -->|"抓列表"| LIST
    CHECK -->|"抓內文"| CONTENT
    CHECK <-->|"讀寫進度/統計"| KV
    CHECK -->|"新公告 → 寄信"| MAILER
    MAILER --> OWNER
    MAILER --> SUBS
    VISITOR --> DASH
    DASH -->|"即時抓最新公告"| LIST
    DASH <--> KV
    VISITOR -->|"訂閱"| SUB
    SUB -->|"建立目的地地址<br/>→ 觸發驗證信"| ROUTING
    SUBS -->|"取消訂閱"| UNSUB
```

### 運作流程

1. **Cron 觸發**（每小時整點）→ 對 5 個公佈欄 POST 列表 API，收集 `nid > lastNid` 的公告（跨欄位以 nid 去重；整頁全新時翻頁，最多 5 頁）
2. 依 nid 由舊到新，逐則抓內文＋附件 → 先寄站長（成功才推進 `lastNid`，失敗下次重來，保證不漏不重複）→ 再廣播給訂閱者（未完成驗證者自動跳過）
3. **儀表板**即時渲染：KV 統計＋現抓五個公佈欄最新 5 筆
4. **訂閱**：呼叫 Cloudflare API 建立 Email Routing 目的地地址 → Cloudflare 自動寄驗證信 → 點驗證後即可收信（Email Workers 只能寄給已驗證地址，天然雙重確認）

## 📂 專案結構

```
ahsnccu-ann/
├── wrangler.toml          # Worker 設定：cron、KV、send_email、自訂網域、vars
├── src/
│   ├── index.js           # 主程式：抓取、比對、廣播、訂閱 API、路由
│   ├── dashboard.js       # 儀表板 HTML（雙語/雙主題/RWD/訂閱表單）
│   ├── email-template.js  # 通知信 HTML 模板＋訂閱結果頁
│   └── og-image.js        # OG 預覽圖（1200×630 PNG base64）
├── README.md
└── AGENT.md               # 給 AI 代理的專案說明
```

## 🚀 部署

### 前置需求

- 網域託管在 Cloudflare（本例 `pg72.tw`），並啟用 Email Routing
- 站長收件信箱已是 Email Routing 的已驗證目的地地址
- Node.js + `npx wrangler login`

### 步驟

```sh
# 1. 建 KV namespace，把輸出的 id 填進 wrangler.toml
npx wrangler kv namespace create SEEN

# 2. 建 API token（供訂閱功能建立驗證地址）
#    dash.cloudflare.com/profile/api-tokens → Custom token
#    權限：Account / Email Routing Addresses / Edit
npx wrangler secret put CF_API_TOKEN

# 3. 改 wrangler.toml：MAIL_FROM / MAIL_TO / TRIGGER_KEY / CF_ACCOUNT_ID / routes

# 4. 部署
npx wrangler deploy

# 5. 建立基準（記錄現有公告、不寄信）
curl "https://<你的網域>/run?key=<TRIGGER_KEY>&seed=1"
```

### 端點

| 端點 | 說明 |
|---|---|
| `GET /` | 監控儀表板 |
| `GET /run?key=<TRIGGER_KEY>` | 手動觸發檢查（`&seed=1` 只記錄進度不寄信） |
| `GET /test?key=<TRIGGER_KEY>` | 寄測試信給站長 |
| `POST /api/subscribe` | 訂閱，body `{"email":"..."}` |
| `GET /unsub?e=<email>&t=<token>` | 取消訂閱（信中連結） |
| `GET /og.png` | OG 社群預覽圖 |

### 常用維運

```sh
# 看目前進度
npx wrangler kv key get lastNid --namespace-id <id> --remote

# 回退進度重寄（例：重寄 nid 30660 之後的公告）
npx wrangler kv key put lastNid "30659" --namespace-id <id> --remote

# 即時日誌
npx wrangler tail ahsnccu-ann
```

## ⚙️ 設定一覽（wrangler.toml）

| 項目 | 說明 |
|---|---|
| `triggers.crons` | `0 * * * *` 每小時整點 |
| `MAIL_FROM` / `MAIL_FROM_NAME` | 寄件地址（須為 Cloudflare 上的網域）與顯示名稱 |
| `MAIL_TO` | 站長收件信箱（進度以此寄送成功為準） |
| `TRIGGER_KEY` | 手動端點的密碼 |
| `CF_ACCOUNT_ID` | Cloudflare 帳號 ID（訂閱 API 用） |
| `CF_API_TOKEN`（secret） | Email Routing Addresses: Edit 權限 |

## 🙌 Credits

- **想法／需求**：[PGpenguin72](https://pg72.tw)
- **設計＋實作**：Claude（Anthropic）— 由 [Claude Code](https://claude.com/claude-code) 完成
- **資料來源**：[國立政治大學附屬高級中學](https://www.ahs.nccu.edu.tw)
