/* =====================================================================
 * 一起記 — 使用說明分頁
 * ===================================================================== */
'use strict';

const HELP = [
  {
    id: 'start',
    title: '🚀 三步驟開始',
    body: () => html`<ol class="help-steps">
      <li><b>記一筆</b>：在「記帳」按右下角的「＋」，選分類、輸入金額、選帳戶，按「記下來」。</li>
      <li><b>設預算</b>：首頁點「🎯 設定每月預算」，之後就會看到這個月還剩多少、每天平均可以花多少。</li>
      <li><b>找朋友分帳</b>：到「群組」建立群組，按「邀請朋友」用 LINE 或 Gmail 邀請，大家記的帳會即時同步。</li>
    </ol>
    <p>資料都存在你的 Google 帳號裡，換手機、用電腦，登入同一個帳號就會回來。</p>
    <div class="row wrap"><button class="btn sm" data-act="go" data-route="home">${icon('wallet', 16)} 去記帳</button>
      <button class="btn sm" data-act="go" data-route="ledgers">${icon('users', 16)} 去群組</button></div>`,
  },
  {
    id: 'personal',
    title: '📒 個人記帳',
    body: () => html`<ul>
      <li><b>支出／收入／轉帳</b>：記一筆的最上面可以切換。轉帳是帳戶之間搬錢（例如從銀行領現金、繳信用卡），不算花費也不算收入。</li>
      <li><b>分類</b>：點一下圖示選分類；分類格最後的「＋」可以直接新增。分類的名稱、圖示、順序可以到「設定」修改。</li>
      <li><b>帳戶</b>：首頁的帳戶卡片會顯示每個帳戶的餘額。點卡片可以改名稱和「一開始的餘額」；信用卡欠款請填負數。</li>
      <li><b>預算</b>：可以設每月總預算，也可以幫各分類設預算。快用完（剩不到 20%）或超支時，記帳後會提醒你。</li>
      <li><b>改或刪</b>：點一下紀錄就能編輯；手機上把紀錄<b>往左滑</b>會出現「編輯」「刪除」。刪錯了 5 秒內可以按「復原」。</li>
      <li><b>看以前的月份</b>：首頁和統計上方的「‹ 12 月 ›」可以切換月份，點中間的月份回到這個月。</li>
    </ul>`,
  },
  {
    id: 'group',
    title: '👥 群組與即時同步',
    body: () => html`<ul>
      <li><b>建立群組</b>：「群組」→「建立群組」，選<b>日常</b>（室友、聚餐）或<b>旅行</b>（有日期、可以開公基金、記外幣），把一起分帳的人加進名單。朋友還沒用 App 也可以先加名字。</li>
      <li><b>邀請朋友</b>：進到群組按「邀請朋友」：
        <br>・<b>用 LINE 傳邀請</b>：朋友點連結 → 用 Google 登入 → 按「加入群組」。
        <br>・<b>用 Gmail 邀請</b>：輸入朋友的 Gmail，他登入後會在「群組」頁看到邀請。</li>
      <li><b>我是誰</b>：朋友第一次加入時會問「名單裡哪一位是你」，選了之後就會接手那個名字的帳。</li>
      <li><b>即時同步</b>：加入後，任何人新增、修改、刪除帳目，其他人的手機馬上會更新，不用再互傳。</li>
      <li><b>退出／刪除</b>：群組右上「⋯」可以退出群組（帳目留給其他人），建立的人可以刪除整個群組。「封存」只是從自己的列表收起來，不影響別人。</li>
    </ul>
    <div class="notice info small">在 LINE 裡點連結時，請用手機的瀏覽器開啟（Google 不允許在 LINE 內建瀏覽器登入）。我們的邀請連結會自動幫你用外部瀏覽器開。</div>`,
  },
  {
    id: 'record',
    title: '✏️ 群組記帳小技巧',
    body: () => html`<ul>
      <li><b>數字鍵盤可以算式</b>：直接打 <code>120+80*2</code>、<code>(300+450)/3</code>，會自動算好。</li>
      <li><b>常用金額</b>：鍵盤上方的 50、100、500…一點就帶入，可在「設定」修改。</li>
      <li><b>誰付的</b>：點頭像選付款人；如果是好幾個人一起付，點「👥 多人合付」並填每人付多少，會提示「還差多少」。</li>
      <li><b>再記一筆</b>：連續記好幾筆時按「再記一筆」，面板不會關，付款人和分法會保留。</li>
      <li><b>外幣</b>：旅行群組可以設定幣別與匯率，記帳時點上方的幣別（例如 JPY），會自動換算成台幣。</li>
      <li><b>更多欄位</b>：點分法下方那一列（顯示「🍜 餐飲 · 今天」的地方）展開，可以改分類、日期、加備註或 #標籤。</li>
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
      <li>建立旅行群組時打開「公基金」，選保管人。</li>
      <li>到群組的「公基金」分頁按「記錄繳交」，記下每人繳了多少；之後要再湊錢就按「再收一輪」。</li>
      <li>記帳時付款人選「公基金支付」，就是從公基金付。</li>
      <li>分頁會顯示餘額、每天平均花多少、<b>還能撐幾天</b>，餘額太低會提醒。</li>
      <li>公基金不夠付時，會問你要不要<b>拆成兩筆</b>：公基金付剩下的，其餘由某人先代墊。</li>
    </ul>`,
  },
  {
    id: 'settle',
    title: '🤝 結算：誰該給誰',
    body: () => html`<ul>
      <li>群組的「結算」分頁會列出每個人的淨額，綠色是可以拿回、紅色是還要付。</li>
      <li>「最少轉帳建議」會用最少次數的轉帳把帳結清（公基金剩下的錢也會一起算進去）。</li>
      <li>付完錢按「標記已還」，那筆就會記成還款，淨額跟著歸零。只還一部分或私下還的錢，可以在「還款紀錄」按「手動新增」。</li>
      <li>按「複製結算文字」可以直接貼到 LINE 群組。</li>
      <li>首頁的「群組分帳」卡片會加總你在所有群組「還要付」和「可拿回」的金額。</li>
    </ul>`,
  },
  {
    id: 'faster',
    title: '⚡ 省時功能',
    body: () => html`<ul>
      <li><b>快捷模板</b>：群組裡常記的帳（早餐均分、房租）存成模板，群組上方會出現大按鈕，一點就填好。在帳目編輯畫面按「存為模板」也可以。</li>
      <li><b>週期性帳目</b>：房租、Netflix 這類每月或每週固定的群組帳，用模板設定後，打開網頁時會自動補記到期的帳目。</li>
      <li><b>常用商品</b>：逐項明細時可以搜尋點選，常用的會排前面。</li>
      <li><b>常用成員組合</b>：「室友三人」這種固定組合存起來，建群組時一鍵帶入（在「群組 → 成員」）。</li>
    </ul>
    <button class="btn sm" data-act="go" data-route="settings">${icon('gear', 16)} 去設定</button>`,
  },
  {
    id: 'find',
    title: '🔍 找帳與統計',
    body: () => html`<ul>
      <li>下方的「統計」：選月份，看支出、收入、結餘，分類圓餅圖、每日長條圖、分類預算用了多少，還有你在各群組負擔多少。</li>
      <li>群組明細上方可以<b>搜尋</b>名稱、備註、標籤；「篩選」可以依分類、成員、付款人、日期範圍篩選。</li>
      <li>群組的「統計」分頁：分類圓餅圖、每日支出、每個人「實際付出 vs 應負擔」。</li>
      <li><b>個人明細表</b>：群組「統計」分頁最上面（或右上「⋯」）→ 選一個人、選期間（全部、旅行期間、本月、上個月、近 7 天，或自己改起訖日期），列出他每筆負擔多少、付了多少。可以「存成圖片」（長按圖片存到相簿，或直接分享到 LINE）、「複製明細」貼成文字，或「下載 CSV」用 Excel 打開。</li>
    </ul>`,
  },
  {
    id: 'data',
    title: '💾 帳號與資料',
    body: () => html`<ul>
      <li>用 Google 帳號登入，資料存在雲端（Google Firebase）。換手機、用電腦登入同一個帳號，資料就會回來。</li>
      <li>你的個人收支只有你自己看得到；群組的帳目只有加入群組的人看得到。</li>
      <li><b>沒網路也能記</b>：離線時照常記帳，連上網路後會自動上傳。</li>
      <li>「設定 → 匯出備份」可以另外存一份 JSON 檔；「匯出 CSV」可以用 Excel 或 Google 試算表打開。</li>
      <li><b>加到主畫面</b>：用手機瀏覽器打開網站 → 分享（iPhone）或選單（Android）→「加入主畫面」，就能像 App 一樣使用。</li>
    </ul>
    <button class="btn sm" data-act="go" data-route="settings">${icon('download', 16)} 去備份</button>`,
  },
  {
    id: 'faq',
    title: '❓ 常見問題',
    body: () => html`<dl class="help-dl">
      <dt>群組的帳會算進我的個人支出嗎？</dt><dd>不會自動算進去，避免重複。「統計」最下面會另外列出你在各群組這個月負擔多少。如果是你先付的錢，也可以自己在個人記帳記一筆。</dd>
      <dt>朋友點了邀請連結卻不能登入？</dt><dd>多半是在 LINE 或 Facebook 的內建瀏覽器打開的。請點右上角「⋯」→「用預設瀏覽器開啟」再登入。</dd>
      <dt>為什麼有人多分到 1 元？</dt><dd>金額除不盡時，多出來的 1 元會依成員名單順序給前面的人，讓總和剛好等於帳單金額。</dd>
      <dt>兩個人同時改同一筆帳？</dt><dd>以最後儲存的為準，另一個人的畫面會馬上更新成最新的內容。</dd>
      <dt>成員可以刪除嗎？</dt><dd>還沒記過帳的成員可以刪除；已經有帳目的只能「封存」，歷史帳目會保留。</dd>
      <dt>以前只存在手機裡的資料呢？</dt><dd>第一次登入時，如果這台裝置有舊資料，會問你要不要搬到帳號裡；搬過去後舊帳本會變成你的群組。</dd>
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
    <p class="small muted mb">「一起記」是個人記帳＋朋友分帳的記帳本。點標題展開說明。</p>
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
    <p class="tiny muted center" style="margin-top:28px">一起記 · Google 登入 · 雲端即時同步</p>`;
}

ACT.helpToggle = (d) => (UI.helpOpen[d.id] = !UI.helpOpen[d.id]);
ACT.helpAll = () => {
  const allOpen = HELP.every((s) => UI.helpOpen[s.id]);
  UI.helpOpen = Object.fromEntries(HELP.map((s) => [s.id, !allOpen]));
};
