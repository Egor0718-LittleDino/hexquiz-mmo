# HexQuiz MMO v7 — 多人六角格答題爭地戰

結合 2.5D 立體六角格、Simplex 群島生成、多房間／班級代碼、聯盟組隊、限時爭霸賽、互動小地圖、即時戰報聊天、六大類道具、野生魔物 BOSS、任務簽到與教師專屬 CSV 題庫後台的即時多人網頁遊戲。

## 主要功能亮點
- **多房間與班級對戰**：支援公共群島大廳與自訂 6 碼房間代碼（一鍵複製 `?room=CODE` 邀請連結），可設定地圖大小、公開／私人房與指定科目。
- **聯盟組隊 & 限時賽制**：支援 2～4 隊聯盟協同開拓與協防、倒數計時與自動結算頒獎台、房主／教師一鍵重開與全房體力補給。
- **正式上線安全與平衡**：
  - 教師驗證碼（`TEACHER_CODE`）權限隔離題庫後台，防止學生誤刪或竄改題目。
  - 平衡體力系統（每 5 秒自動回 1 點 + 3 分鐘冷卻課間休息 +40 + 商店藥水）。
  - 全面 HTML 跳脫防 XSS，持久化自動生成或自訂 `JWT_SECRET`。
- **桌面與手機／平板雙棲體驗**：單指拖曳、雙指縮放、手機底部工具列與抽屜式地塊操作盾牌、可點擊跳轉的即時小地圖。

## 環境變數
| 變數 | 說明 | 預設值 |
|------|------|--------|
| `PORT` | 監聽埠號 | `3000` |
| `DATA_DIR` | SQLite 資料庫與金鑰儲存目錄（雲端請掛載持久磁碟） | `./data` |
| `JWT_SECRET` | JWT 簽章密鑰（未設定時自動生成並保存於 `DATA_DIR/.jwt_secret`） | 自動生成 |
| `TEACHER_CODE` | 教師註冊／升級驗證碼 | `TEACHER2026` |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web 用戶端 ID（設定後自動啟用 Google 登入與帳號綁定） | 未啟用 |

## 本地啟動方式（需 Node.js 24+）
```bash
npm install
npm start
```
啟動後前往 `http://localhost:3000`。

## 雲端部署
- **Railway（推薦）**：內建 `Dockerfile`（Node 24）+ 掛載 Volume 到 `/data`（對應 `DATA_DIR=/data`），完整支援 WebSocket 與 SQLite 持久化。
- **Render**：內建 `render.yaml`（含 1GB Persistent Disk 與 `/health` 健康檢查）。
