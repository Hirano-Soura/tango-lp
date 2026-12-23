// 通知タブに載せるお知らせ。ブラウザの API に触れない(INV-6)。規則は Docs/25_Notices.md。
// 新しいお知らせは先頭に足す。id は既読の記録(端末ごとの設定 noticesSeen)の鍵なので、載せたあとは変えない。

/**
 * @typedef {object} Notice
 * @property {string} id 既読の記録の鍵。載せたあとは変えない
 * @property {string} date 載せた日(YYYY-MM-DD)
 * @property {string} version 載せた版(core/version.js の VERSION と同じ形)
 * @property {string} title
 * @property {boolean} important 重要なお知らせ。読むまで通知タブのボタンに赤い点を出す
 * @property {string[]} body 段落。アプリの中の固定の文なので、画面は esc を通さず HTML として入れる
 * @property {'trans'} [action] 本文の下に出す操作。trans は「自他の無い動詞に自他を補う」(Docs/20_ImportFormat.md §6)
 * @property {string} [requires] この項目(core/lang.js の fields)を持つ言語の単語帳にだけ出す(新LP版。自他のお知らせは英語だけ)
 */

/** @type {readonly Readonly<Notice>[]} */
export const NOTICES = Object.freeze([
  {
    id: '2026-12-23-gender-label',
    date: '2026-12-23',
    version: '0.35.0',
    title: '名詞の性が色で分かるようになりました',
    important: false,
    body: [
      '名詞の見出し語を、性ごとの色で塗り分けました(男性 der は青・女性 die は赤・中性 das は緑・複数形でしか使わない名詞の die は黄土色)。'
        + '左の濃い色が冠詞、右の薄い色が名詞です。学習・単語帳・記録・取り込みの確認表のどれにも付きます。',
      '見出し語の下の複数形(「die Hunde」など)の die は女性の冠詞ではないので、色を付けません。性を入れていない名詞には付かないので、「単語帳」の「編集」で「性」を選んでください。',
    ],
    requires: 'gender',
  },
  {
    id: '2026-12-21-fixation',
    date: '2026-12-21',
    version: '0.34.0',
    title: '答えるたびに「定着度」の増減が出るようになりました',
    important: false,
    body: [
      '4 択で答えると、判定の下に、その語の定着度(覚えたことがどれだけ長持ちするかの目安)が回答の前後でどれだけ動いたかをバーで出します。'
        + '「連続正解」「間隔十分」「思い違い」など、動いた要因も添えます。緑は上げた要因、赤は下げた要因か、伸びを抑えた要因です。',
      '見分けやすいように、名前を 2 つ変えました。「覚え具合」は「保持率」(時間がたつと下がる、今どれだけ覚えているかの推定値)、'
        + '出題する語の「定着重視」は「早め重視」になりました。計算と出題の順、これまでの記録は変わりません。',
    ],
  },
  {
    id: '2026-12-21-mixed-book',
    date: '2026-12-21',
    version: '0.32.0',
    title: '英語とドイツ語の単語帳をまとめて学習できるようになりました',
    important: false,
    body: [
      '見出しの右に「混合・英語・ドイツ語」の切り替えを置きました。「混合」を押すと、英語とドイツ語の単語帳の語をまぜて出題します。'
        + '答えた結果は、それぞれの言語の単語帳に記録されます。問題カード・単語帳・記録には、語の言語を「英」「独」の印で出します。',
      '混合の画面では語を足したり直したりできません。「追加」や「編集」から、その言語の単語帳へ移って行います。切り替えは今のタブのまま移ります。',
    ],
  },
  {
    id: '2026-12-19-pos-color',
    date: '2026-12-19',
    version: '0.31.0',
    title: '品詞が色で分かるようになりました',
    important: false,
    body: [
      '品詞の印を品詞ごとの色にしました(名詞は青・動詞は橙・形容詞は青緑・副詞は黄緑・前置詞は茶・接続詞は灰青・代名詞は桃・間投詞は金)。'
        + '学習の問題カードの上端と、単語帳の各語の左端にも、その色の帯が付きます。品詞が 2 つある語(形/副 など)は、帯が 2 色に分かれます。',
      '句表現は元の品詞の色(副詞句なら副詞の色)、品詞の無い語は灰色です。4 択の選択肢には色を付けません(誤答の語の品詞が答えの手がかりにならないように)。',
    ],
  },
  {
    id: '2026-12-19-forms-row',
    date: '2026-12-19',
    version: '0.31.0',
    title: '動詞の三基本形・形容詞の比較級・名詞の複数形を大きく出すようにしました',
    important: false,
    body: [
      '変化(三基本形・比較級と最上級・複数形)を、品詞の後ろの小さい灰色の字から、見出し語のすぐ下の行に移しました。'
        + '形ごとに「3単現」「過去」「完了」「比較級」「最上級」「複数形」と名前を添え、学習のカードでは大きく出します。',
      '名詞の複数形は冠詞を付けて「die Hunde」のように出します。複数形の無い名詞は「複数形なし」と出ます。変化を直すときは、今までどおり「単語帳」の「編集」の「変化」の欄に書きます。',
    ],
    requires: 'plural',
  },
  {
    id: '2026-12-17-score',
    date: '2026-12-17',
    version: '0.30.0',
    title: '学習の既定の出題が「おすすめ」に変わりました',
    important: true,
    body: [
      '学習タブの既定の出題を、復習ミックスから「おすすめ」に変えました。語ごとに、前に答えてからの時間と、これまでの答え'
        + '(わかる・わからない・思い違い)から覚え具合を見積もり、出す時期の来た語から 1 問ずつ出します。'
        + '回の区切りは無く、途中でやめても、次に開いたときは答えたばかりの語ではなく、今出すべき語から始まります。',
      '初めて「わかる」と答えて正解した語は、しばらく(約 40 日)出しません。そのぶん、知らなかった語と最近足した語を多く出します。'
        + '画面の「今日の残り」が 0 になったら、そこで区切ってかまいません。',
      '「出題する語」では、ほかに「定着重視」(出す時期が来たばかりの語から)と「取りこぼし重視」(出す時期を最も過ぎた語から)、'
        + 'これまでの復習ミックスや並べ方も選べます。選んだものは次に開いたときも使います。'
        + '記録タブに「覚え具合」の列を足しました。',
    ],
  },
  {
    id: '2026-10-07-trans',
    date: '2026-10-07',
    version: '0.22.0',
    title: '動詞に「他」「自」の印が付くようになりました(他動詞・自動詞の区別)',
    important: true,
    body: [
      '動詞に、他動詞か自動詞かを示す印を付けられるようになりました。単語帳・学習の画面・取り込みの確認表で、品詞の横に'
        + '「他」(他動詞: 目的語を直接とる)、「自」(自動詞: 目的語を直接とらない。前置詞が要る)、「他自」(どちらにも使う)と出ます。'
        + 'TOEIC の Part 5 では、自他の区別がよく問われます。',
      '「追加」→「AI に頼む」の依頼文も変わりました。AI は品詞を「動(他)」のように自他を添えて答え、'
        + '自他で意味が変わる動詞は意味を「(他)取り戻す ／ (自)回復する」のように分けて答えます。',
      '<b>前から登録してある語には、自他が付いていません。</b>自他の無い動詞があれば、下のボタンでそれらだけを並べた依頼文を作れます。'
        + 'AI に貼り、返ってきた答えを「まとめて取り込む」に貼ると、確認表を経て自他だけを書き足します(意味や例文は変わりません)。'
        + '1 語ずつ直すときは、「単語帳」の「編集」で「自他」を選びます。',
    ],
    action: 'trans',
    requires: 'trans',
  },
  {
    id: '2026-10-07-speech',
    date: '2026-10-07',
    version: '0.21.0',
    title: '発音と例文を読み上げられるようになりました',
    important: false,
    body: [
      '学習の画面で、見出し語の横の「発音」を押すと読み上げます。答えたあと(カードは裏を見せたあと)は「例文を聞く」で例文も読めます。',
      '問題を出すたびに自動で読ませたいときや、声と速さを選ぶときは「設定」→「読み上げ」を使います。'
        + '端末の中にある音声だけで読み、単語や例文を外部へ送りません。',
    ],
  },
]);

/**
 * その言語の単語帳に出すお知らせ(requires の項目を言語が持つものだけ)。
 * @param {readonly Readonly<Notice>[]} notices
 * @param {Pick<import('./lang.js').LangSpec, 'fields'>} lang
 * @returns {Readonly<Notice>[]}
 */
export function noticesFor(notices, lang) {
  return notices.filter((n) => !n.requires || lang.fields.includes(n.requires));
}

/**
 * 複数の言語の単語帳に出すお知らせ(混合の単語帳。どれかの言語に出すお知らせを、表の順のまま 1 つずつ)。
 * @param {readonly Readonly<Notice>[]} notices
 * @param {readonly Pick<import("./lang.js").LangSpec, "fields">[]} langs
 * @returns {Readonly<Notice>[]}
 */
export function noticesForLangs(notices, langs) {
  return notices.filter((n) => langs.some((l) => noticesFor([n], l).length > 0));
}

/**
 * まだ読んでいない重要なお知らせ。1 つでもあれば、通知タブのボタンに赤い点を出す。
 * @param {readonly Readonly<Notice>[]} notices
 * @param {readonly string[]} seen 既読の id
 * @returns {Readonly<Notice>[]}
 */
export function unreadImportant(notices, seen) {
  const s = new Set(seen);
  return notices.filter((n) => n.important && !s.has(n.id));
}

/**
 * まだ読んでいないお知らせの id(重要でないものも含む)。通知タブを開いたときに既読にし、「新着」の印を付ける。
 * @param {readonly Readonly<Notice>[]} notices
 * @param {readonly string[]} seen
 * @returns {string[]}
 */
export function unreadIds(notices, seen) {
  const s = new Set(seen);
  return notices.filter((n) => !s.has(n.id)).map((n) => n.id);
}
