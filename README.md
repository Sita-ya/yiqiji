# 一起記 v2

個人記帳＋朋友分帳的網頁 App。用 Google 帳號登入，資料存在雲端（Firebase），群組裡的帳目會**即時同步**給所有成員。
純 HTML + JavaScript，**不需要安裝任何程式、不需要建置**。

- **記帳（首頁）**：支出／收入／轉帳、多個帳戶與餘額、每月預算與分類預算。
- **群組**：日常或旅行分帳、四種分法、公基金、最少轉帳結算；用 LINE 連結或 Gmail 邀請朋友加入。
- **統計**：每月收支、分類圓餅圖、每日長條圖、預算使用率、各群組負擔。

## 第一次：設定 Firebase（約 10 分鐘，只要做一次）
Firebase 是 Google 的免費雲端資料庫，一般個人／朋友使用在免費額度內。

1. 打開 <https://console.firebase.google.com> → 用你的 Google 帳號登入 →「建立專案」，名稱例如 `yiqiji`（Google Analytics 可以關掉）。
2. 左邊選單「建構 → Authentication」→「開始使用」→「登入方式」分頁 → 選「Google」→ 啟用 → 選你的支援電子郵件 → 儲存。
3. 同一頁的「設定」分頁 →「授權網域」→「新增網域」→ 輸入 `sita-ya.github.io`。
4. 左邊選單「建構 → Firestore Database」→「建立資料庫」→ 位置選 `asia-east1（台灣）` → 選「以正式版模式啟動」→ 建立。
5. 建好後點上方「規則」分頁 → 把裡面的內容全部刪掉 → 貼上本資料夾 `firestore.rules` 的全部內容 →「發布」。
6. 左上齒輪「專案設定」→ 往下到「您的應用程式」→ 點網頁圖示 `</>` → 暱稱隨便填（不用勾 Hosting）→ 註冊。
   畫面會出現一段 `const firebaseConfig = { apiKey: ..., ... }`，把大括號裡的內容複製下來。
7. 用記事本打開 `firebase-config.js`，把 `const FIREBASE_CONFIG = null;` 改成貼上的內容，例如：
   ```js
   const FIREBASE_CONFIG = {
     apiKey: 'AIza...',
     authDomain: 'yiqiji-xxxx.firebaseapp.com',
     projectId: 'yiqiji-xxxx',
     storageBucket: 'yiqiji-xxxx.appspot.com',
     messagingSenderId: '1234567890',
     appId: '1:1234567890:web:abcdef',
   };
   ```
   這些值不是密碼，放在公開網站上是正常的；資料安全由第 5 步的規則保護（每個人只看得到自己的個人帳和自己加入的群組）。
8. 照下面的步驟上傳到 GitHub。

## 放上 GitHub Pages
1. 進入 repo →「Add file」→「Upload files」，把 **這個資料夾裡的檔案全選**（23 個）拖進去，按「Commit changes」。
   - 所有檔案都在同一層，沒有子資料夾；要拖資料夾「裡面」的檔案，不是 `yiqiji-web` 資料夾本身。
   - 從舊版更新時：v2 **刪除了 `share.js`**，請在 GitHub 上點開它 → 右上「⋯」→「Delete file」。
2. 第一次架設時：repo 的「Settings」→「Pages」→ Source 選「Deploy from a branch」，Branch 選 `main`、`/ (root)`，按 Save。
3. 約一分鐘後打開 <https://sita-ya.github.io/yiqiji/>。手機可用瀏覽器的「加入主畫面」，像 App 一樣使用。

更新檔案後，請把 `sw.js` 第一行的 `VERSION` 改一個新數字（目前 `yiqiji-v7`），手機才會拿到新版。

## 檔案
| 檔案 | 內容 |
|---|---|
| `index.html` | 入口，依序載入下面的 .js |
| `firebase-config.js` | **你的 Firebase 設定**（要自己貼） |
| `firestore.rules` | 資料庫安全規則（貼到 Firebase 主控台，不會被網頁載入） |
| `core.js` | 分攤計算、金額、預設分類與帳戶 |
| `store.js` | 資料、查詢（Q）與動作（A） |
| `view.js` | 畫面框架、圖示、抽屜、提示 |
| `cloud.js` | Google 登入、雲端同步、群組邀請與加入 |
| `personal.js` | 記帳首頁、記一筆、帳戶、預算、統計 |
| `pages.js` / `expense.js` | 群組、群組帳目、結算、公基金、成員 |
| `settings.js` / `help.js` / `onboard.js` / `app.js` | 設定、說明、新手引導、路由 |
| `style.css`、`sw.js`、`manifest.webmanifest`、圖示 | 樣式、離線快取、加入主畫面 |
| `test.html` | 分帳計算的驗收測試（打開就會跑） |

## 在自己電腦上測試（不用 Firebase）
`firebase-config.js` 保持 `null` 時，在 `localhost` 打開會進入**測試模式**：登入畫面可以選假帳號，資料存在這台電腦的瀏覽器。
開兩個分頁、登入不同的假帳號，就能模擬兩個人在同一個群組即時同步。（在網路上沒設定 Firebase 時，會顯示「尚未設定」。）

## 舊版資料
以前只存在手機瀏覽器裡的帳本，第一次在**同一支手機、同一個瀏覽器**登入時，會問要不要搬到帳號裡；搬過去後舊帳本會變成你的群組。

## 注意
- Google 不允許在 LINE／Facebook 的內建瀏覽器登入。邀請連結會自動要求 LINE 用手機瀏覽器開啟；若還是不行，請點右上「⋯」→「用預設瀏覽器開啟」。
- 沒網路時也能記帳，連上網路後會自動上傳。
