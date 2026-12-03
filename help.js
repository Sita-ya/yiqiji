/* =====================================================================
 * 一起記 — 使用說明分頁
 * ===================================================================== */
'use strict';

const HELP = [
  {
    id: 'start',
    title: '🚀 三步驟開始',
    body: () => html`<ol class="help-steps">
      <li><b>加成員</b>：到「成員」輸入一起記帳的人（室友、旅伴）。成員名單所有帳本共用，加一次就好。</li>
      <li><b>建帳本</b>：在「帳本」按「建立帳本」，選<b>日常</b>（室友、聚餐）或<b>旅行</b>（有日期、可以開公基金、記外幣），勾選參與的人。</li>
      <li><b>記一筆</b>：進到帳本按右下角的「＋」，輸入金額、誰付的、怎麼分，按「記下來」。</li>
    </ol>
    <p>到「設定 → 我是誰」選自己，帳本就會顯示「我還要付」或「我可以拿回」多少。</p>
    <div class="row wrap"><button class="btn sm" data-act="go" data-route="members">${icon('users', 16)} 去加成員</button>
      <button class="btn sm" data-act="go" data-route="ledgers">${icon('notebook', 16)} 去建帳本</button></div>`,
  },
  {
    id: 'record',
    title: '✏️ 記帳小技巧',
    body: () => html`<ul>
      <li><b>數字鍵盤可以算式</b>：直接打 <code>120+80*2</code>、<code>(300+450)/3</code>，會自動算好。</li>
      <li><b>常用金額</b>：鍵盤上方的 50、100、500…一點就帶入，可在「設定」修改。</li>
      <li><b>誰付的</b>：點頭像選付款人；如果是好幾個人一起付，點「👥 多人合付」並填每人付多少，會提示「還差多少」。</li>
      <li><b>再記一筆</b>：連續記好幾筆時按「再記一筆」，面板不會關，付款人和分法會保留。</li>
      <li><b>外幣</b>：旅行帳本可以設定幣別與匯率，記帳時點上方的幣別（例如 JPY），會自動換算成台幣。</li>
      <li><b>更多欄位</b>：點分法下方那一列（顯示「🍜 餐飲 · 今天」的地方）展開，可以改分類、日期（補記昨天的帳）、加備註或 #標籤。</li>
      <li><b>改或刪</b>：在明細點一下帳目就能編輯；手機上把帳目<b>往左滑</b>會出現「編輯」「刪除」。刪錯了 5 秒內可以按「復原」。</li>
    </ul>`,
  },
  {
    id: 'split',
    title: '➗ 四種分法',
    body: () => html`<dl class="help-dl">
      <dt>均分</dt><dd>勾選要分的人，平均分攤。除不盡的 1 元會依成員名單順序補給前面的人，總和一定剛好。<br><span class="muted">例：100 元 3 人 → 34、33、33</span></dd>
      <dt>指定金額</dt><dd>直接寫每人負擔多少。會提示「還剩多少未分配」，也可以一鍵讓剩下的由其他人均分。</dd>
      <dt>按份數</dt><dd>大人 1 份、小孩 0.5 份這類情況。<br><span class="muted">例：900 元，A、B 各 1 份、C 0.5 份 → 360、360、180</span></dd>
      <dt>逐項明細</dt><dd>聚餐各點各的：一項一項輸入品名、價格和誰吃的，再加服務費、折扣、運費，會依比例算好每個人該付多少。和收據總額對不起來時會提醒差多少。</dd>
    </dl>`,
  },
  {
    id: 'fund',
    title: '💰 公基金（旅行）',
    body: () => html`<p>旅行時大家先湊一筆錢，由一個人保管，共同花費直接從裡面付。</p>
    <ul>
      <li>建立旅行帳本時打開「公基金」，選保管人。</li>
      <li>到帳本的「公基金」分頁按「記錄繳交」，記下每人繳了多少；之後要再湊錢就按「再收一輪」。</li>
      <li>記帳時付款人選「公基金支付」，就是從公基金付。</li>
      <li>分頁會顯示餘額、每天平均花多少、<b>還能撐幾天</b>，餘額太低會提醒。</li>
      <li>公基金不夠付時，會問你要不要<b>拆成兩筆</b>：公基金付剩下的，其餘由某人先代墊。</li>
    </ul>`,
  },
  {
    id: 'settle',
    title: '🤝 結算：誰該給誰',
    body: () => html`<ul>
      <li>帳本的「結算」分頁會列出每個人的淨額，綠色是可以拿回、紅色是還要付。</li>
      <li>「最少轉帳建議」會用最少次數的轉帳把帳結清（公基金剩下的錢也會一起算進去）。</li>
      <li>付完錢按「標記已還」，那筆就會記成還款，淨額跟著歸零。只還一部分或私下還的錢，可以在「還款紀錄」按「手動新增」。</li>
      <li>按「複製結算文字」可以直接貼到 LINE 群組。</li>
    </ul>`,
  },
  {
    id: 'share',
    title: '📲 跟朋友同步（LINE 分享）',
    body: () => html`<p>每個人的資料都存在自己手機裡，想讓朋友也看到，就用分享連結傳給他。</p>
    <ul>
      <li><b>分享整本</b>：帳本右上「⋯」→「分享給朋友（LINE）」→「用 LINE 傳送」。</li>
      <li><b>分享一筆</b>：記完帳後提示上的「分享」，或帳目編輯畫面的「分享這筆」。</li>
      <li><b>訊息附說明</b>：傳出去的訊息會附上給朋友看的使用步驟，朋友第一次用也看得懂；不需要的話在分享畫面取消勾選。</li>
      <li><b>朋友點開</b>：會先看到預覽（新增、修改、刪除幾筆，他要付多少），按確認才會加入。</li>
      <li><b>第一次收到</b>：會問「對方名單裡的阿華，是不是你名單裡的阿華」，選好之後會記住。</li>
      <li><b>之後有修改</b>：再分享一次就好。兩邊都改過同一筆時，以最後修改的為準；刪除也會同步。</li>
      <li><b>帳目很多</b>：選「上次分享後的變動」只傳新的部分，連結會短很多。</li>
    </ul>
    <div class="notice info small">朋友如果把「一起記」加到 iPhone 主畫面使用：請他在 LINE 長按連結 → 拷貝，再到「帳本 → 收到分享」貼上。（iPhone 主畫面上的 App 和 Safari 的資料是分開的。）</div>`,
  },
  {
    id: 'faster',
    title: '⚡ 省時功能',
    body: () => html`<ul>
      <li><b>快捷模板</b>：常記的帳（早餐均分、房租）存成模板，帳本上方會出現大按鈕，一點就填好。在帳目編輯畫面按「存為模板」也可以。</li>
      <li><b>週期性帳目</b>：房租、Netflix 這類每月或每週固定的帳，用模板設定後，打開網頁時會自動補記到期的帳目。</li>
      <li><b>常用商品</b>：逐項明細時可以搜尋點選，常用的會排前面。</li>
      <li><b>分類與標籤</b>：分類可以新增、改圖示、調順序；#標籤方便之後搜尋（例如 #要報帳）。</li>
      <li><b>常用成員組合</b>：「室友三人」這種固定組合存起來，建帳本時一鍵帶入。</li>
    </ul>
    <button class="btn sm" data-act="go" data-route="settings">${icon('gear', 16)} 去設定</button>`,
  },
  {
    id: 'find',
    title: '🔍 找帳與統計',
    body: () => html`<ul>
      <li>明細上方可以<b>搜尋</b>名稱、備註、標籤；「篩選」可以依分類、成員、付款人、日期範圍篩選。</li>
      <li>帳本的「統計」分頁：分類圓餅圖、每日支出、每個人「實際付出 vs 應負擔」。</li>
      <li>下方的「統計」分頁：選月份，看你自己在所有帳本的花費。</li>
    </ul>`,
  },
  {
    id: 'data',
    title: '💾 資料與備份',
    body: () => html`<ul>
      <li>不用註冊、不用登入。資料<b>只存在這台裝置的瀏覽器</b>，不會上傳到任何地方。</li>
      <li>⚠️ 清除瀏覽器資料、換手機前，請先到「設定 → 匯出備份」存一份 JSON 檔；新手機用「匯入備份」就能還原。每 30 天會提醒一次。</li>
      <li>「匯出 CSV」可以用 Excel 或 Google 試算表打開。</li>
      <li><b>加到主畫面</b>：用手機瀏覽器打開網站 → 分享（iPhone）或選單（Android）→「加入主畫面」，就能像 App 一樣使用，沒網路也打得開。</li>
    </ul>
    <button class="btn sm" data-act="go" data-route="settings">${icon('download', 16)} 去備份</button>`,
  },
  {
    id: 'faq',
    title: '❓ 常見問題',
    body: () => html`<dl class="help-dl">
      <dt>為什麼有人多分到 1 元？</dt><dd>金額除不盡時，多出來的 1 元會依成員名單順序給前面的人，讓總和剛好等於帳單金額。</dd>
      <dt>朋友看不到我記的帳？</dt><dd>資料不會自動同步，要用「分享給朋友」傳連結給他，他點開確認後才會出現。</dd>
      <dt>朋友點了連結，資料卻不見？</dt><dd>可能是在 LINE 內建瀏覽器或另一個瀏覽器打開的。請用平常開「一起記」的同一個瀏覽器，或用「帳本 → 收到分享」貼上連結。</dd>
      <dt>成員可以刪除嗎？</dt><dd>還沒記過帳的成員可以刪除；已經有帳目的只能「封存」，歷史帳目會保留。</dd>
      <dt>電腦和手機的資料會一樣嗎？</dt><dd>不會自動一樣。可以用「分享給朋友」傳給自己，或用匯出／匯入備份搬資料。</dd>
    </dl>`,
  },
];

function viewHelpPage() {
  if (!UI.helpOpen) UI.helpOpen = { start: true };
  const allOpen = HELP.every((s) => UI.helpOpen[s.id]);
  return html`
    <div class="page-head">
      <h1>使用說明</h1>
      <button class="btn sm" data-act="helpAll">${allOpen ? '全部收合' : '全部展開'}</button>
    </div>
    <p class="small muted mb">「一起記」是給室友、聚餐、旅行用的分帳記帳本。點標題展開說明。</p>
    <button class="btn sm mb" data-act="replayTips">${icon('repeat', 16)} 重新播放新手引導</button>
    <div class="stack">
      ${HELP.map((s) => {
        const open = !!UI.helpOpen[s.id];
        return html`<section class="card help-item ${open ? 'open' : ''}">
          <button class="help-head" data-act="helpToggle" data-id="${s.id}" aria-expanded="${open ? 'true' : 'false'}">
            <span class="grow">${s.title}</span>${icon(open ? 'up' : 'down', 20)}
          </button>
          ${open ? html`<div class="help-body">${s.body()}</div>` : ''}
        </section>`;
      })}
    </div>
    <p class="tiny muted center" style="margin-top:28px">一起記 · 資料儲存在本機 · 不需登入</p>`;
}

ACT.helpToggle = (d) => (UI.helpOpen[d.id] = !UI.helpOpen[d.id]);
ACT.helpAll = () => {
  const allOpen = HELP.every((s) => UI.helpOpen[s.id]);
  UI.helpOpen = Object.fromEntries(HELP.map((s) => [s.id, !allOpen]));
};
