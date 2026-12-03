# 一起記

室友、聚餐、旅行的分帳記帳網頁。純 HTML + JavaScript，**不需要安裝任何程式、不需要建置**。

## 直接使用
- 電腦上：雙擊 `index.html` 就能用（資料存在該瀏覽器裡）。
- 測試：打開 `test.html` 會跑核心計算的驗收測試。

## 放上 GitHub Pages
1. 在 GitHub 建立新的 repository（例如 `yiqiji`）。
2. 進入 repo →「Add file」→「Upload files」，把 **這個資料夾裡的所有檔案與資料夾**（index.html、style.css、js/、icons/、sw.js、manifest.webmanifest…）拖進去，按「Commit changes」。
   - 請用拖曳的方式（用「choose your files」選檔會無法選資料夾），`js` 與 `icons` 兩個資料夾要整個拖進去，上傳後 repo 首頁要看得到 `index.html`、`js/`、`icons/` 並排。
   - 不要拖「yiqiji-web」這個外層資料夾本身，要拖它「裡面」的東西，否則網址會多一層。
3. repo 的「Settings」→「Pages」→ Source 選「Deploy from a branch」，Branch 選 `main`、資料夾 `/ (root)`，按 Save。
4. 約一分鐘後網址會是 `https://你的帳號.github.io/yiqiji/`。手機打開後可用瀏覽器的「加入主畫面」，離線也能開。

更新檔案後，請把 `sw.js` 第一行的 `VERSION` 改一個新數字，手機才會拿到新版。

## 注意
資料只存在各自裝置的瀏覽器（localStorage），不會上傳。換手機或清除瀏覽器資料前，請到「設定 → 備份」匯出 JSON。
