// CardPilot v2 Universal Rules Engine
// - 50+ curated rule groups covering 180+ Japanese chains & services
// - Romaji -> Hiragana normalization, multi-token AND search, bigram fuzzy matching
// - Dynamic goal-aware card switching + strict suboptimal payment auditing

export const CARD_META = {
  SMBC: {
    code: 'SMBC',
    name: '三井住友カード ゴールド（NL）',
    shortName: '三井住友NL',
    badge: '三井住友',
    color: '#047857',
    dot: '#059669',
    baseRate: '通常0.5% / 対象店7.0%',
  },
  JCB: {
    code: 'JCB',
    name: 'JCBゴールド（ザ・プレミア）',
    shortName: 'JCBゴールド',
    badge: 'JCB',
    color: '#1d4ed8',
    dot: '#2563eb',
    baseRate: '通常0.5% / パートナー1.0〜10.0%',
  },
  AMEX: {
    code: 'AMEX',
    name: 'ヒルトン・オナーズ アメックス',
    shortName: 'ヒルトンAmex',
    badge: 'ヒルトン',
    color: '#b45309',
    dot: '#d97706',
    baseRate: '2pt/100円（ヒルトン3pt）',
  },
  AMAZON: {
    code: 'AMAZON',
    name: 'Amazon Prime Mastercard',
    shortName: 'Amazon MC',
    badge: 'Amazon MC',
    color: '#334155',
    dot: '#475569',
    baseRate: 'Amazon 2.0% / セール3.0%〜',
  },
};

// Lightweight Hepburn/Kunrei Romaji -> Hiragana converter for queries like "gasuto", "sutaba", "sebun"
const ROMAJI_TABLE = [
  ['sha', 'しゃ'], ['shi', 'し'], ['shu', 'しゅ'], ['sho', 'しょ'],
  ['chi', 'ち'], ['cha', 'ちゃ'], ['chu', 'ちゅ'], ['cho', 'ちょ'],
  ['tsu', 'つ'], ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'],
  ['nya', 'にゃ'], ['nyu', 'にゅ'], ['nyo', 'にょ'],
  ['hya', 'ひゃ'], ['hyu', 'ひゅ'], ['hyo', 'ひょ'],
  ['mya', 'みゃ'], ['myu', 'みゅ'], ['myo', 'みょ'],
  ['rya', 'りゃ'], ['ryu', 'りゅ'], ['ryo', 'りょ'],
  ['gya', 'ぎゃ'], ['gyu', 'ぎゅ'], ['gyo', 'ぎょ'],
  ['ja', 'じゃ'], ['ji', 'じ'], ['ju', 'じゅ'], ['jo', 'じょ'],
  ['bya', 'びゃ'], ['byu', 'びゅ'], ['byo', 'びょ'],
  ['pya', 'ぴゃ'], ['pyu', 'ぴゅ'], ['pyo', 'ぴょ'],
  ['fa', 'ふぁ'], ['fi', 'ふぃ'], ['fe', 'ふぇ'], ['fo', 'ふぉ'],
  ['ka', 'か'], ['ki', 'き'], ['ku', 'く'], ['ke', 'け'], ['ko', 'こ'],
  ['sa', 'さ'], ['si', 'し'], ['su', 'す'], ['se', 'せ'], ['so', 'そ'],
  ['ta', 'た'], ['ti', 'ち'], ['tu', 'つ'], ['te', 'て'], ['to', 'と'],
  ['na', 'な'], ['ni', 'に'], ['nu', 'ぬ'], ['ne', 'ね'], ['no', 'の'],
  ['ha', 'は'], ['hi', 'ひ'], ['fu', 'ふ'], ['hu', 'ふ'], ['he', 'へ'], ['ho', 'ほ'],
  ['ma', 'ま'], ['mi', 'み'], ['mu', 'む'], ['me', 'め'], ['mo', 'も'],
  ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'],
  ['ra', 'ら'], ['ri', 'り'], ['ru', 'る'], ['re', 'れ'], ['ro', 'ろ'],
  ['wa', 'わ'], ['wo', 'を'],
  ['ga', 'が'], ['gi', 'ぎ'], ['gu', 'ぐ'], ['ge', 'げ'], ['go', 'ご'],
  ['za', 'ざ'], ['zi', 'じ'], ['zu', 'ず'], ['ze', 'ぜ'], ['zo', 'ぞ'],
  ['da', 'だ'], ['di', 'ぢ'], ['du', 'づ'], ['de', 'で'], ['do', 'ど'],
  ['ba', 'ば'], ['bi', 'び'], ['bu', 'ぶ'], ['be', 'べ'], ['bo', 'ぼ'],
  ['pa', 'ぱ'], ['pi', 'ぴ'], ['pu', 'ぷ'], ['pe', 'ぺ'], ['po', 'ぽ'],
  ['a', 'あ'], ['i', 'い'], ['u', 'う'], ['e', 'え'], ['o', 'お'],
];

function romajiToHiragana(str) {
  if (!/^[a-z]+$/.test(str)) return '';
  let i = 0;
  let res = '';
  while (i < str.length) {
    // Double consonant -> っ (except nn)
    if (i + 1 < str.length && str[i] === str[i + 1] && !'aeioun'.includes(str[i])) {
      res += 'っ';
      i++;
      continue;
    }
    if (str[i] === 'n' && (i + 1 === str.length || !'aeiouy'.includes(str[i + 1]))) {
      res += 'ん';
      i += (str[i + 1] === 'n' ? 2 : 1);
      continue;
    }
    let matched = false;
    for (const [rom, kana] of ROMAJI_TABLE) {
      if (str.startsWith(rom, i)) {
        res += kana;
        i += rom.length;
        matched = true;
        break;
      }
    }
    if (!matched) return '';
  }
  return res;
}

export function normToken(str) {
  if (!str) return '';
  const nfkc = str.normalize('NFKC').toLowerCase();
  let out = '';
  for (let i = 0; i < nfkc.length; i++) {
    const code = nfkc.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else if (!/[\s\-ー・/()（）【】「」.,、。&＆]/.test(nfkc[i])) {
      out += nfkc[i];
    }
  }
  return out;
}

function bigrams(s) {
  if (s.length < 2) return new Set(s ? [s] : []);
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

function bigramScore(q, target) {
  if (q.length < 2 || target.length < 2) return 0;
  const qb = bigrams(q);
  const tb = bigrams(target);
  let hits = 0;
  for (const g of qb) if (tb.has(g)) hits++;
  return hits / qb.size;
}

// Universal Japanese Merchant & Category Database (2026–2027 verified rules)
export const STORE_RULES = [
  // === 1. CONVENIENCE STORES ===
  {
    id: 'seven',
    name: 'セブン-イレブン',
    category: 'コンビニ',
    aliases: ['セブン', 'セブンイレブン', '7-11', '711', 'せぶん', 'コンビニ'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: 'Apple Pay / Google PayのVisaタッチ決済。iD・カード現物タッチ・差し込みは対象外。2027年2月以降はたばこ対象外。',
      reason: '対象コンビニ最大7%還元。三井住友の年間10万円ライン確保の中核。',
    },
    secondary: { card: 'JCB', rate: '1.5%（J-POINT 3倍）', note: '事前登録済みのJCBなら3倍。Amazon Prime MCも条件満たせば高還元。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円修行を急ぐ場合。' },
    quickTag: true,
    merchantMatch: ['セブン-イレブン'],
  },
  {
    id: 'lawson',
    name: 'ローソン / ナチュラルローソン / ローソンストア100',
    category: 'コンビニ',
    aliases: ['ローソン', 'ナチュラルローソン', 'ローソンストア100', 'ローソンスリーエフ', 'lawson', 'コンビニ'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: 'スマホのVisaタッチ決済（iD・現物カードタッチ不可）。',
      reason: '対象コンビニ7%還元。JCBパートナー対象外のため三井住友が最適。',
    },
    secondary: { card: 'AMAZON', rate: '1.5%', note: 'Amazon Prime MCのコンビニ基本還元。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円枠に算入。' },
    quickTag: true,
    merchantMatch: ['ローソン'],
  },
  {
    id: 'familymart',
    name: 'ファミリーマート',
    category: 'コンビニ',
    aliases: ['ファミリーマート', 'ファミマ', 'familymart', 'コンビニ'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（実質約1.0%＋150万円枠）',
      howToPay: 'スマホのAmexタッチまたは現物カード。',
      reason: '三井住友7%・JCBパートナーともに非対象。日常決済としてヒルトン150万円修行へ集約するのが合理的。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'AMAZON', rate: '1.5%', note: '単発還元率を優先するならAmazon Prime MC（年1万円利用で差は約50〜100円）。' },
    third: { card: 'JCB', rate: '0.5%', note: 'ヒルトン達成後の受け皿。' },
    quickTag: true,
    merchantMatch: ['ファミリーマート'],
  },
  {
    id: 'ministop',
    name: 'ミニストップ',
    category: 'コンビニ',
    aliases: ['ミニストップ', 'ministop', 'コンビニ'],
    primary: {
      card: 'AMEX',
      rate: '2027/2/1以降 2pt/100円（1月末までSMBC 7%）',
      howToPay: '2027年1月31日までは三井住友スマホタッチ7%。2027年2月1日からは対象外改定のためヒルトンへ切替。',
      reason: '三井住友カードの2027年2月改定でミニストップが7%対象外になるため。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'SMBC', rate: '2027/1/31まで7.0% → 以降0.5%', note: '改定日までは三井住友スマホタッチが最優先。' },
    third: { card: 'JCB', rate: '0.5%', note: 'ヒルトン達成後。' },
    merchantMatch: ['ミニストップ'],
  },
  {
    id: 'seicomart_poplar',
    name: 'セイコーマート / ポプラ / 生活彩家',
    category: 'コンビニ',
    aliases: ['セイコーマート', 'セコマ', 'ポプラ', '生活彩家', 'ハセガワストア', 'コンビニ'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: 'スマホのVisaタッチ決済。',
      reason: '三井住友カードの対象コンビニ7%還元対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: '通常還元＋150万円枠。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['セイコーマート'],
  },
  {
    id: 'other_conv',
    name: 'デイリーヤマザキ / NewDays / キヨスク',
    category: 'コンビニ',
    aliases: ['デイリーヤマザキ', 'ニューデイズ', 'newdays', 'キヨスク', 'ベルマート', 'コンビニ'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'タッチ決済または差し込み決済（ICOCA残高払いを避ける）。',
      reason: '三井住友7%・JCBパートナー非対象のためヒルトン修行に集約。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'Amex非対応端末やヒルトン達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },

  // === 2. SKYLARK / FAMILY RESTAURANTS / FAST FOOD ===
  {
    id: 'gusto_bamiyan_jonathan',
    name: 'ガスト / バーミヤン / ジョナサン',
    category: 'ファミレス（すかいらーく）',
    aliases: ['ガスト', 'ガスと', 'バーミヤン', 'ジョナサン', 'すかいらーく', 'ファミレス', 'gusto'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: '必ず店頭レジでカード／タッチ決済。すかいらーくアプリのテーブル決済はJCB 20倍対象外。',
      reason: 'J-POINTパートナー事前登録で20倍（10%還元）。三井住友の7%を上回ります。',
    },
    secondary: { card: 'SMBC', rate: '7.0%（スマホVisaタッチ）', note: 'JCB非対応時や三井住友10万円調整枠としても高還元。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円修行を最優先する場合。' },
    quickTag: true,
    merchantMatch: ['ガスト'],
  },
  {
    id: 'skylark_others',
    name: 'しゃぶ葉 / 夢庵 / ステーキガスト / から好し / むさしの森珈琲 / 藍屋',
    category: 'ファミレス（すかいらーく）',
    aliases: ['しゃぶ葉', '夢庵', 'ステーキガスト', 'から好し', 'むさしの森珈琲', '藍屋', 'グラッチェ', '魚屋路', 'chawan', 'ラオハナ', '桃菜', 'とんから亭', 'すかいらーく', 'ファミレス'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: '店頭レジでスマホのVisaタッチ決済（テーブル決済は対象外に注意）。',
      reason: 'すかいらーくグループの対象ブランドは三井住友スマホタッチで7%還元。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円枠に算入。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%（一部ブランド20倍要確認）', note: 'JCB 20倍対象外ブランドは通常還元。' },
  },
  {
    id: 'yoshinoya_sukiya',
    name: '吉野家 / すき家',
    category: '牛丼・ファストフード',
    aliases: ['吉野家', 'よしのや', 'すき家', 'すきや', '牛丼', 'ぎゅうどん'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: '事前にJ-POINTパートナー登録のうえJCBで決済（条件の最新変更はJCBサイト要確認）。',
      reason: 'JCB J-POINTパートナー20倍（10%）で三井住友7%より高還元。',
    },
    secondary: { card: 'SMBC', rate: '7.0%（スマホVisaタッチ）', note: 'スマホVisaタッチで安定7%還元。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン修行枠。' },
  },
  {
    id: 'mcdonalds',
    name: 'マクドナルド',
    category: 'ファストフード',
    aliases: ['マクドナルド', 'マック', 'マクド', 'モバイルオーダー', 'mcdonalds', 'ハンバーガー'],
    primary: {
      card: 'JCB',
      rate: '10.0%（モバイルオーダー・デリバリー限定）',
      howToPay: 'モバイルオーダーならJCB（10%）。店頭レジ・ドライブスルーなら三井住友スマホタッチ（7%）。',
      reason: '注文方法によってJCB 10%と三井住友 7%を使い分けるのが最適。',
    },
    secondary: { card: 'SMBC', rate: '7.0%（店頭スマホタッチ）', note: '店頭注文・ドライブスルーは三井住友スマホタッチが最強。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: '通常還元。' },
    quickTag: true,
  },
  {
    id: 'saizeriya',
    name: 'サイゼリヤ',
    category: 'ファミレス',
    aliases: ['サイゼリヤ', 'サイゼ', 'saizeriya', 'ファミレス'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: 'セルフレジで「クレジットカード」を選び、スマホのVisaタッチ決済。',
      reason: '対象飲食店7%還元。JCBパートナー対象外のため三井住友一択。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン修行枠。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%', note: '通常還元。' },
    quickTag: true,
    merchantMatch: ['サイゼリヤ'],
  },
  {
    id: 'smbc7_dining',
    name: 'モスバーガー / ケンタッキー / はま寿司 / ココス / かっぱ寿司 / フレッシュネス',
    category: 'ファストフード・回転寿司・ファミレス',
    aliases: ['モスバーガー', 'モス', 'ケンタッキー', 'kfc', 'はま寿司', 'ココス', 'かっぱ寿司', 'フレッシュネスバーガー', '回転寿司', '寿司', 'ハンバーガー', 'ファミレス'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: '店頭レジでスマホのVisaタッチ決済（iD・現物カードタッチ不可）。',
      reason: '三井住友カードの対象飲食店7%還元ブランド。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円枠。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'ohsho',
    name: '餃子の王将',
    category: '中華・飲食',
    aliases: ['餃子の王将', '王将', 'おうしょう', '中華'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（モバイルオーダー限定）',
      howToPay: '公式アプリのモバイルオーダー事前決済で三井住友（7%）。店頭直接払いは対象外のためヒルトンへ。',
      reason: 'モバイルオーダー限定で三井住友7%対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円（店頭払い時）', note: '店頭レジでの支払いはヒルトン修行へ集約。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'general_chains_dining',
    name: '松屋 / スシロー / くら寿司 / 丸亀製麺 / デニーズ / ロイヤルホスト / 大戸屋 / やよい軒 / びっくりドンキー / 一蘭 / ミスド',
    category: '一般飲食チェーン',
    aliases: [
      '松屋', 'スシロー', 'くら寿司', '丸亀製麺', 'デニーズ', 'ロイヤルホスト', '大戸屋', 'やよい軒',
      'びっくりドンキー', 'バーガーキング', 'サブウェイ', '一蘭', 'ずんどう屋', '魁力屋', '天下一品',
      'ラーメン', 'ミスタードーナツ', 'ミスド', 'サーティワン', '居酒屋', '焼肉', 'レストラン', '飲食', '外食', '食事', 'ランチ'
    ],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（実質約1.0%＋150万円枠）',
      howToPay: 'Apple Payデフォルトのヒルトン・アメックスで決済（Amex非対応店のみJCB）。',
      reason: '三井住友7%・JCBパートナー非対象の飲食店はすべてヒルトン150万円修行へ集約。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%（100万円枠）', note: 'Amex非対応店舗やヒルトン150万円達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    quickTag: true,
    merchantMatch: ['一蘭', 'ミスタードーナツ'],
  },

  // === 3. CAFES ===
  {
    id: 'starbucks',
    name: 'スターバックス コーヒー',
    category: 'カフェ',
    aliases: ['スターバックス', 'スタバ', 'starbucks', 'カフェ', 'コーヒー'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: '店頭直接払いは0.5%になるため不可。スタバカードへのオンライン入金・オートチャージ・モバイルオーダーでJCB決済。',
      reason: 'J-POINTパートナー事前登録＋オンライン入金／モバイルオーダーで10%還元。',
    },
    secondary: { card: 'SMBC', rate: '7.0%（モバイルオーダー限定）', note: 'スタバのモバイルオーダー事前決済のみ三井住友7%対象（店頭払いは0.5%）。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: '店頭直接払いの場合。' },
    quickTag: true,
    merchantMatch: ['スターバックス コーヒー'],
  },
  {
    id: 'saintmarc',
    name: 'サンマルクカフェ',
    category: 'カフェ',
    aliases: ['サンマルク', 'サンマルクカフェ', 'チョコクロ', 'カフェ'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: 'J-POINTパートナー事前登録のうえJCBで決済。',
      reason: 'J-POINTパートナー20倍（10%還元）対象店舗。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン修行用。', dynamicSwitchToJCB: true },
    third: { card: 'SMBC', rate: '0.5%', note: '三井住友7%対象外。' },
  },
  {
    id: 'doutor',
    name: 'ドトールコーヒーショップ / エクセルシオール カフェ',
    category: 'カフェ',
    aliases: ['ドトール', 'ドトールコーヒー', 'エクセルシオール', 'doutor', 'カフェ', 'コーヒー'],
    primary: {
      card: 'SMBC',
      rate: '7.0%（スマホVisaタッチ）',
      howToPay: '店頭レジでスマホのVisaタッチ決済（オンラインチャージ7%特典は終了済みのため注意）。',
      reason: '対象カフェ7%還元。三井住友の年間10万円ライン確保にも貢献。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン修行枠。', dynamicSwitchToJCB: true },
    third: { card: 'JCB', rate: '0.5%', note: '通常還元。' },
    quickTag: true,
    merchantMatch: ['ドトールコーヒーショップ', 'エクセルシオール カフェ'],
  },
  {
    id: 'other_cafes',
    name: 'コメダ珈琲 / タリーズ / ベローチェ / プロント / 星乃珈琲 / 上島珈琲店',
    category: 'カフェ',
    aliases: ['コメダ', 'コメダ珈琲', 'タリーズ', 'ベローチェ', 'プロント', '星乃珈琲', '上島珈琲', 'ヒロコーヒー', 'ブルーボトル', '珈琲館', 'カフェ', '喫茶店'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（Amex非対応の個人喫茶等はJCB）。',
      reason: '特約対象外カフェのためヒルトン150万円修行へ集約。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'Amex不可店・ヒルトン達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },

  // === 4. DELIVERY ===
  {
    id: 'dominos',
    name: 'ドミノ・ピザ',
    category: 'フードデリバリー',
    aliases: ['ドミノピザ', 'ドミノ', 'ピザ', 'デリバリー'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: 'J-POINTパートナー事前登録のうえオンライン・店頭でJCB決済。',
      reason: 'J-POINTパートナー20倍（10%還元）。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: '通常還元。', dynamicSwitchToJCB: true },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'ubereats',
    name: 'Uber Eats（ウーバーイーツ）',
    category: 'フードデリバリー',
    aliases: ['ウーバーイーツ', 'ウーバー', 'ubereats', 'デリバリー'],
    primary: {
      card: 'JCB',
      rate: '1.5%（J-POINT 3倍）',
      howToPay: 'Uber Eatsアプリの支払い方法にJCBゴールドを設定（事前登録済みで3倍確認済）。',
      reason: 'J-POINTパートナー3倍（1.5%）＋JCB 100万円集計対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円（実質約1.0%）', note: 'ヒルトン150万円を急ぐ場合。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['Uber Eats'],
  },
  {
    id: 'other_delivery',
    name: '出前館 / Wolt / Rocket Now / ピザハット / ピザーラ',
    category: 'フードデリバリー',
    aliases: ['出前館', 'wolt', 'ロケットナウ', 'rocketnow', 'ピザハット', 'ピザーラ', 'デリバリー'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'アプリ登録カードをヒルトン・アメックスへ。',
      reason: '特約対象外のためヒルトン150万円修行へ集約。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'Amex非対応時・ヒルトン達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },

  // === 5. DRUGSTORES / SUPERMARKETS / RETAIL ===
  {
    id: 'welcia',
    name: 'ウエルシア / ハックドラッグ / 金光薬品',
    category: 'ドラッグストア',
    aliases: ['ウエルシア', 'ウェルシア', 'ハックドラッグ', '金光薬品', 'ドラッグストア', '薬局'],
    primary: {
      card: 'JCB',
      rate: '1.0%（J-POINT 2倍＋100万円枠）',
      howToPay: 'J-POINTパートナー事前登録のうえJCBで決済（WAON POINT / Vポイントカード提示も併用可）。',
      reason: 'J-POINTパートナー2倍対象。ヒルトン（実質約1.0%）と並ぶ還元率でJCB 100万円にも寄与。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円（実質約1.0%）', note: 'ヒルトン150万円枠を優先する場合。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'drugstores_general',
    name: 'マツモトキヨシ / ココカラファイン / スギ薬局 / ツルハ / サンドラッグ / コスモス',
    category: 'ドラッグストア',
    aliases: ['マツキヨ', 'マツモトキヨシ', 'ココカラファイン', 'スギ薬局', 'ツルハ', 'サンドラッグ', 'コスモス', 'トモズ', 'キリン堂', 'ドラッグストア', '薬局'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（※調剤薬局の処方箋分はアメックス半減対象のためJCB推奨）。',
      reason: '日用品購入はヒルトン150万円修行へ集約。処方箋（調剤）のみ医療扱いの半減回避でJCB。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: '処方箋（調剤薬局）やAmex不可店（コスモス等現金中心店に注意）。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'seijoishii',
    name: '成城石井',
    category: 'スーパー',
    aliases: ['成城石井', 'せいじょういしい', 'スーパー'],
    primary: {
      card: 'JCB',
      rate: '1.0%（J-POINT 2倍）',
      howToPay: 'J-POINTパートナー事前登録のうえJCB決済。',
      reason: 'J-POINTパートナー2倍対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円優先時。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'costco',
    name: 'コストコ（Costco）',
    category: 'スーパー・倉庫店',
    aliases: ['コストコ', 'costco', 'スーパー'],
    primary: {
      card: 'AMAZON',
      rate: '1.0%（Mastercard限定！）',
      howToPay: 'コストコはMastercardブランドしか使えません。保有カードの中で使えるAmazon Prime Mastercard一択。',
      reason: 'Visa（三井住友）・JCB・Amexはいずれもコストコ決済非対応。',
    },
    secondary: { card: 'SMBC', rate: '利用不可（Visaのため）', note: 'コストコでは決済不可。' },
    third: { card: 'AMEX', rate: '利用不可', note: 'コストコでは決済不可。' },
  },
  {
    id: 'supermarkets_general',
    name: 'イオン / ライフ / フレスコ / ダイエー / 関西スーパー / 阪急オアシス / 業務スーパー / オーケー / 西友 / カルディ',
    category: 'スーパー・食品',
    aliases: ['イオン', 'まいばすけっと', 'ライフ', 'サミット', 'フレスコ', 'ダイエー', '関西スーパー', '阪急オアシス', '業務スーパー', 'オーケー', 'okストア', '西友', 'イトーヨーカドー', 'ヤオコー', 'カルディ', 'スーパー', '食料品'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（共通食費はワンバンク運用継続）。',
    reason: '個人分のスーパー買い物はヒルトン150万円修行の安定ベース。',
    dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'Amex非対応スーパー・ヒルトン達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: [],
  },
  {
    id: 'biccamera',
    name: 'ビックカメラ / コジマ / ソフマップ',
    category: '家電量販店',
    aliases: ['ビックカメラ', 'コジマ', 'ソフマップ', 'ビックドラッグ', '家電', '家電量販店'],
    primary: {
      card: 'JCB',
      rate: '1.0%（J-POINT 2倍＋100万円枠）',
      howToPay: 'J-POINTパートナー事前登録のうえJCBで決済（家電単価が大きいため目標調整に有効）。',
      reason: 'J-POINTパートナー2倍対象。大型家電購入時は目標進捗に応じてヒルトンと選択。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円（実質約1.0%）', note: 'ヒルトン150万円達成を最優先する場合。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'electronics_home',
    name: 'ヨドバシカメラ / ヤマダデンキ / エディオン / ジョーシン / ニトリ / IKEA / 無印良品 / ユニクロ / GU / ドンキ / 100均',
    category: '家電・家具・アパレル・日用品',
    aliases: ['ヨドバシ', 'ヤマダデンキ', 'ケーズデンキ', 'エディオン', 'ジョーシン', '上新電機', 'ノジマ', 'ニトリ', 'ビッグウッド', 'ikea', 'イケア', '無印良品', '無印', 'ユニクロ', 'uniqlo', 'gu', 'ジーユー', 'zara', 'ドンキ', 'ドンキホーテ', 'ダイソー', 'セリア', 'キャンドゥ', 'コーナン', 'カインズ', 'ロフト', 'ハンズ', '家電', '家具', '服', 'アパレル', '100均'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（高額家電・家具は150万円到達を一気に早めます）。',
      reason: '特約対象外の大型小売・日用品はヒルトン150万円修行の中核。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'ヒルトン150万円達成後はすべてJCBへ。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'takashimaya',
    name: '高島屋',
    category: '百貨店',
    aliases: ['高島屋', 'タカシマヤ', 'たかしまや', '百貨店', 'デパート'],
    primary: {
      card: 'JCB',
      rate: '最大2.0%（J-POINT 最大4倍）',
      howToPay: 'J-POINTパートナー事前登録のうえJCBゴールドで決済。',
      reason: 'J-POINTパートナー優待（プレミアムカード優遇あり）で高還元。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円修行を優先する場合。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'dept_malls',
    name: '阪急うめだ / 阪急メンズ / 阪神 / 大丸松坂屋 / 伊勢丹三越 / ルクア / グランフロント / ららぽーと / アウトレット',
    category: '百貨店・商業施設',
    aliases: ['阪急うめだ', '阪急百貨店', '阪急メンズ', '阪神梅田', '大丸', '松坂屋', '伊勢丹', '三越', 'そごう', '西武', 'ルクア', 'グランフロント', 'グラングリーン', 'イオンモール', 'ららぽーと', 'アウトレット', '百貨店', 'デパート', 'ショッピングモール'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（150万円超過後はJCBへスイッチ）。',
      reason: '単価が大きくヒルトン150万円達成に大きく寄与。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'ヒルトン150万円達成後のJCB 100万円調整枠。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['阪急うめだ本店', '阪急メンズ大阪'],
  },

  // === 6. EC / SUBSCRIPTIONS / DIGITAL ===
  {
    id: 'amazon',
    name: 'Amazon.co.jp / Prime Day / プライム会費 / Kindle',
    category: 'EC・通販',
    aliases: ['amazon', 'アマゾン', 'プライムデー', 'primeday', 'プライム感謝祭', 'プライム', 'kindle', 'キンドル'],
    primary: {
      card: 'AMAZON',
      rate: '通常2.0% / 大型セール3.0%〜',
      howToPay: 'Amazonアカウントの通常支払い方法に固定（Prime Day等の大型セールは必須）。',
      reason: '通常2.0%・大型セール3.0%以上で常にトップ還元。管理の手間もゼロ。',
    },
    secondary: { card: 'JCB', rate: '1.5%（J-POINT 3倍）', note: '11〜12月にJCB 100万円がわずかに足りない時だけ一時利用。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン追い込み時のみ。' },
    quickTag: true,
    merchantMatch: ['Amazon.co.jp（ショッピング等）', 'Amazonプライム会費'],
  },
  {
    id: 'qoo10_mercari',
    name: 'Qoo10 / メルカリ',
    category: 'EC・フリマ',
    aliases: ['qoo10', 'キューテン', 'メルカリ', 'mercari', 'フリマ'],
    primary: {
      card: 'JCB',
      rate: 'Qoo10 1.5%（3倍） / メルカリ 1.0%（2倍）',
      howToPay: 'J-POINTパートナー事前登録のうえJCBで決済。',
      reason: 'J-POINTパートナー優待＋JCB 100万円集計対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'ヒルトン150万円優先時。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'ec_general',
    name: '楽天市場 / Yahoo!ショッピング / ZOZOTOWN / 一般ネット通販',
    category: 'EC・通販',
    aliases: ['楽天', '楽天市場', 'ヤフーショッピング', 'yahoo', 'zozo', 'zozotown', 'ネット通販', '通販', 'ec'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円枠）',
      howToPay: 'ヒルトン・アメックスで決済（Amex非対応サイトのみJCB）。',
      reason: '特約対象外ECはヒルトン150万円修行へ集約。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%', note: 'Amex非対応EC・ヒルトン達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['ZOZOTOWN'],
  },
  {
    id: 'disneyplus',
    name: 'ディズニープラス（Disney+）',
    category: 'サブスク・動画',
    aliases: ['ディズニープラス', 'disney', 'disneyplus', '動画', 'サブスク'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍）',
      howToPay: 'J-POINTパートナー事前登録のうえ、公式サイト直接契約をJCB決済（アプリ内課金経由に注意）。',
      reason: 'J-POINTパートナー20倍（10%還元）。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: '通常還元。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'apple_google_unext',
    name: 'App Store / Apple（iCloud等）/ Google Play / U-NEXT',
    category: 'サブスク・デジタル',
    aliases: ['apple', 'アップル', 'appstore', 'icloud', 'googleplay', 'unext', 'ユーネクスト', 'サブスク', 'アプリ課金'],
    primary: {
      card: 'JCB',
      rate: '最大2.5%（J-POINT最大5倍＋100万円枠）',
      howToPay: 'Apple Account / Google Playの支払い方法をJCBゴールドに固定（J-POINTパートナー登録）。',
      reason: 'プレミアムカード優待倍率対象かつ毎月の固定費としてJCB 100万円を安定積み上げ。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: '通常還元。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['Apple（App Store / サブスク）'],
  },

  // === 7. TRANSIT / TRAVEL / CAR ===
  {
    id: 'transit_touch',
    name: 'Osaka Metro・関西私鉄・鉄道/バス改札タッチ乗車',
    category: '交通（タッチ乗車）',
    aliases: ['大阪メトロ', 'osakametro', 'メトロ', '地下鉄', '阪急電鉄', '阪神電車', '南海', '近鉄', '京阪', '西鉄', '名鉄', 'バス', 'ゆいレール', '改札', '電車', 'タッチ乗車', '交通'],
    primary: {
      card: 'JCB',
      rate: '10.0%（J-POINT 20倍・2027/5/15まで）',
      howToPay: 'J-POINTパートナー登録のうえ改札・バス読取機へJCB直接タッチ（券売機・ICOCAチャージ・QUICPayは対象外）。',
      reason: '対象190以上の交通事業者で10%還元＋JCB 100万円カウント対象。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'Amexタッチ対応改札のみ。' },
    third: { card: 'SMBC', rate: '0.5%', note: 'JCB非対応のタッチ路線のみ。' },
    quickTag: true,
    merchantMatch: ['Osaka Metro（タッチ決済乗車）', '交通機関タッチ決済（SMBC利用分）'],
  },
  {
    id: 'go_taxi',
    name: 'タクシーアプリ『GO』',
    category: '交通（タクシー）',
    aliases: ['go', 'タクシー', 'taxi', 'ゴー', '配車'],
    primary: {
      card: 'JCB',
      rate: '最大5.0%（J-POINT最大10倍）',
      howToPay: 'J-POINTパートナー登録のうえGO PayにJCBゴールドを設定。',
      reason: 'J-POINTパートナー高倍率優待対象（DiDi・Uberタクシー等は対象外のためヒルトンへ）。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円', note: 'DiDi・Uberタクシー・流し乗車時はヒルトンへ。', dynamicSwitchToJCB: true },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
  },
  {
    id: 'icoca_suica',
    name: 'モバイルICOCA / モバイルSuica / PASMO チャージ',
    category: '交通系ICチャージ（要注意）',
    aliases: ['モバイルicoca', 'icoca', 'イコカ', 'suica', 'スイカ', 'pasmo', 'パスモ', '交通系ic', 'チャージ', 'jr', '定期券'],
    primary: {
      card: 'AMEX',
      rate: '0pt（150万円実績算入見込み・要アプリ確認）',
      howToPay: '保有3社すべてポイント0%。私鉄・メトロはJCBタッチ乗車（10%）へ逃がし、JR必須分だけJCB/SMBCを避ける。',
      reason: 'JCB・三井住友は0ptかつ年間利用額も対象外のため非推奨。ポイント還元を取りたい場合はJ-WESTカード等別枠を検討。',
    },
    secondary: { card: 'JCB', rate: '0%・100万円対象外（非推奨）', note: '実明細で集計対象外を確認済み。' },
    third: { card: 'SMBC', rate: '0%・10万円対象外（非推奨）', note: '公式でポイント・年間集計とも対象外。' },
    quickTag: true,
    merchantMatch: ['モバイルICOCA チャージ'],
  },
  {
    id: 'hilton_hotel',
    name: 'ヒルトン系ホテル（ヒルトン / コンラッド / ダブルツリー / ウォルドーフ / ROKU KYOTO）',
    category: '旅行・ホテル',
    aliases: ['ヒルトン', 'コンラッド', 'ダブルツリー', 'ウォルドーフ', 'lxr', 'キュリオ', 'キャノピー', 'roku', 'hilton', 'ホテル'],
    primary: {
      card: 'AMEX',
      rate: '3pt/100円（通常1.5倍＋ゴールド特典）',
      howToPay: 'ヒルトン公式サイト予約・現地フロント決済でヒルトン・アメックスを使用。',
      reason: 'ヒルトン・ポートフォリオ内は3pt/100円の特別加算＋朝食無料等のゴールド特典。',
    },
    secondary: { card: 'JCB', rate: '0.5%', note: '通常還元のみ。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元のみ。' },
  },
  {
    id: 'travel_flights',
    name: 'ホテル予約（Agoda / Booking / Relux / じゃらん / 楽天トラベル）・航空券（ANA / JAL）・新幹線（スマートEX）',
    category: '旅行・航空・新幹線',
    aliases: ['旅行', 'ホテル', 'agoda', 'アゴダ', 'booking', 'ブッキング', 'hotelux', 'relux', 'じゃらん', '楽天トラベル', '一休', 'ana', 'jal', '航空券', '飛行機', '新幹線', 'スマートex', 'えきねっと'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（150万円修行の主力）',
      howToPay: 'ヒルトン150万円達成まではヒルトン・アメックスに集約（達成後はJCBへ切替）。',
      reason: '高額決済のためヒルトン150万円達成を大幅に早めます（※JCBトラベル利用時のみJCB 20倍）。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%（JCBトラベルは20倍）', note: 'ヒルトン達成後やAmex非対応サイト。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['Agoda（ホテル予約）', 'HoteLux（ホテル予約）', 'Booking.com（ホテル予約）', 'ANA（航空券）'],
  },
  {
    id: 'gas_car',
    name: 'ガソリンスタンド（apollostation / ENEOS / コスモ石油）・駐車場・レンタカー・ETC',
    category: '車・ガソリン・ETC',
    aliases: ['ガソリン', 'apollostation', '出光', '昭和シェル', 'eneos', 'エネオス', 'コスモ石油', 'タイムズ', '駐車場', 'コインパーキング', 'レンタカー', 'トヨタシェア', 'オートバックス', 'イエローハット', 'etc', '高速道路'],
    primary: {
      card: 'JCB',
      rate: 'apollostation・タイムズ(アプリ) 1.0% / ETC 0.5%',
      howToPay: 'apollostation・タイムズクラブアプリ精算・ETCはJCB。ENEOS・コスモ・レンタカーはヒルトン150万円修行へ。',
      reason: 'ガソリン・駐車場のJ-POINTパートナー対象店とETCはJCB、その他車関連はヒルトンが効率的。',
    },
    secondary: { card: 'AMEX', rate: '2pt/100円（ENEOS・レンタカー等）', note: 'ENEOS・コスモ石油・レンタカー・カー用品はヒルトン150万円枠へ。', dynamicSwitchToJCB: true },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: ['ETC（高速道路料金）', 'ENEOS（ガソリン）', 'コスモ石油（ガソリン）'],
  },

  // === 8. FIXED BILLS / TAX / MEDICAL / E-MONEY ===
  {
    id: 'utilities',
    name: '公共料金（電気・ガス・水道）・NHK受信料',
    category: '公共料金・固定費',
    aliases: ['電気', 'オクトパス', '関西電力', '東京電力', 'ガス', '大阪ガス', '大ガス', '東京ガス', '水道', '水道料金', 'nhk', '公共料金', '光熱費'],
    primary: {
      card: 'JCB',
      rate: '0.5%（減額なし＋100万円集計対象）',
      howToPay: '各社の自動引き落としにJCBゴールドを直接登録。',
      reason: 'アメックスは電気・ガス・水道が200円＝1ptに半減（NHKは0pt）。JCBなら減額なしで100万円枠の土台に。',
    },
    secondary: { card: 'SMBC', rate: '0.5%', note: '三井住友10万円の補完枠としても可。' },
    third: { card: 'AMEX', rate: '半減200円=1pt（NHKは0pt・非推奨）', note: '半減・対象外のため避ける。' },
    quickTag: true,
    merchantMatch: ['オクトパスエナジー（電気）', '大阪ガス（ガス）'],
  },
  {
    id: 'telecom',
    name: '携帯通信費（ソフトバンク / ドコモ / au / UQ / 楽天モバイル）・光回線（J:COM等）',
    category: '通信費',
    aliases: ['ソフトバンク', 'softbank', 'スマホ', '携帯', 'uq', 'ドコモ', 'au', '楽天モバイル', 'ahamo', 'povo', 'linemo', 'jcom', '光回線', 'インターネット', 'wifi', '通信費'],
    primary: {
      card: 'SMBC',
      rate: '0.5%（SBI積立0.75%維持の防衛柱）',
      howToPay: 'ソフトバンク携帯（年約10.4万円）は三井住友ゴールド（NL）を維持。光回線（J:COM等）はJCBへ。',
      reason: 'ソフトバンク1本を三井住友に置くだけで、SBI積立除外後の年間10万円ラインを確実に突破できます。',
    },
    secondary: { card: 'JCB', rate: '0.5%（100万円集計対象）', note: 'J:COM等のネット回線はJCB固定費枠へ。' },
    third: { card: 'AMEX', rate: '2pt/100円', note: '通常付与（一部収納代行に注意）。' },
    merchantMatch: ['ソフトバンク（携帯通信）', 'UQ mobile（携帯通信）', 'J:COM（ネット・放送）'],
  },
  {
    id: 'tax_furusato',
    name: 'ふるさと納税（さとふる / ふるなび / ふるさとチョイス）・税金・国民年金',
    category: '税金・公金',
    aliases: ['ふるさと納税', 'ふるさと', 'さとふる', 'ふるなび', 'ふるさとチョイス', '税金', '住民税', '国税', '自動車税', '固定資産税', '国民年金', '年金'],
    primary: {
      card: 'JCB',
      rate: '0.5%（減額なし＋100万円集計対象）',
      howToPay: 'ふるさと納税や税金はJCBゴールドで直接決済。',
      reason: 'アメックス直決済は200円＝1ptへ半減。三井住友は国民年金が10万円集計対象外のため、公金系はJCBが最も安全。',
    },
    secondary: { card: 'SMBC', rate: '0.5%（国民年金は対象外）', note: 'ふるさと納税は対象だが国民年金は年間集計対象外。' },
    third: { card: 'AMEX', rate: '半減200円=1pt', note: '直決済はポイント半減。' },
    merchantMatch: ['さとふる（ふるさと納税）'],
  },
  {
    id: 'medical',
    name: '病院 / 歯科 / クリニック / 調剤薬局（処方箋）',
    category: '医療・デンタル',
    aliases: ['病院', '歯医者', '歯科', 'クリニック', '診療所', '調剤薬局', '処方箋', 'ホワイトニング', '医療', '整体'],
    primary: {
      card: 'JCB',
      rate: '0.5%（減額なし＋100万円集計対象）',
      howToPay: '会計窓口でJCBゴールド決済。',
      reason: 'アメックスは病院・歯科・クリニック・調剤薬局が200円＝1ptに半減するためJCBが安全。',
    },
    secondary: { card: 'SMBC', rate: '0.5%', note: '減額なし。' },
    third: { card: 'AMEX', rate: '半減200円=1pt（非推奨）', note: '医療関連はポイント半減。' },
    merchantMatch: [],
  },
  {
    id: 'onebank',
    name: 'ワンバンク（旧B/43・共通口座）',
    category: 'プリペイド・共通財布',
    aliases: ['ワンバンク', 'b43', 'b/43', 'ビーヨンサン', '共通口座', '共同口座', 'ペアカード'],
    primary: {
      card: 'JCB',
      rate: '0pt（JCB年間100万円カウント実測確認済）',
      howToPay: 'JCBゴールドから手数料無料でチャージ継続（年1回MyJCBの集計反映を確認）。',
      reason: '2026年MyJCB公式集計（201万円達成）で年間集計対象を確認済み。JCB 100万円枠の約1/4を自動消化。',
    },
    secondary: { card: 'AMEX', rate: '0pt（150万円算入見込み・手数料無料）', note: '将来JCBで対象外に改定された場合の切替先。' },
    third: { card: 'SMBC', rate: '0.5%〜（将来改定リスクあり）', note: '優先度低。' },
    quickTag: true,
    merchantMatch: ['ワンバンク（旧B/43）チャージ'],
  },
  {
    id: 'emoney_qr',
    name: 'PayPay / 楽天ペイ / au PAY / Kyash / バンドル / JAL Pay / ANA Pay',
    category: '電子マネー・QR決済（要注意）',
    aliases: ['paypay', 'ペイペイ', '楽天ペイ', 'aupay', 'kyash', 'キャッシュ', 'バンドル', 'jalpay', 'anapay', 'nanaco', 'waon', 'edy', '電子マネー', 'qr決済', 'チャージ'],
    primary: {
      card: 'AMEX',
      rate: 'チャージは原則0pt（直接クレカ決済を推奨）',
      howToPay: 'プリペイド／電子マネーへのチャージは3社ともポイント対象外・集計対象外が多い。直接クレカ決済（ヒルトンまたはJCB）を優先。',
      reason: '三井住友・JCBはこれら主要チャージを年間集計対象外に明記。PayPay等は紐付け決済ならカード利用扱い（一部制限あり）。',
    },
    secondary: { card: 'JCB', rate: 'チャージ対象外（非推奨）', note: 'au PAY・FamiPay・Kyash・ANA/JAL Pay等は年間集計対象外。' },
    third: { card: 'SMBC', rate: 'チャージ対象外（非推奨）', note: '2026年3月改定で主要プリペイドチャージは対象外。' },
  },
  {
    id: 'everyday',
    name: 'その他一般店舗（美容室・書店・映画館・温泉・個人飲食店・一般小売）',
    category: '日常決済（標準ルール）',
    aliases: ['美容室', 'サロン', '書店', '本屋', '蔦屋', '紀伊國屋', '映画', 'toho', '温泉', 'サウナ', '買い物', '日常', 'その他'],
    primary: {
      card: 'AMEX',
      rate: '2pt/100円（実質約1.0%＋150万円無料宿泊）',
      howToPay: 'Apple Payデフォルトのヒルトン・アメックスで決済（Amex非対応店のみJCB）。',
      reason: '特約対象外のすべての日常決済をヒルトン150万円修行へ集約。150万円到達後は自動でJCBへ切替。',
      dynamicSwitchToJCB: true,
    },
    secondary: { card: 'JCB', rate: '0.5%（100万円枠）', note: 'Amex非対応店、またはヒルトン150万円達成後。' },
    third: { card: 'SMBC', rate: '0.5%', note: '通常還元。' },
    merchantMatch: [],
  },
];

// Multi-token AND + Romaji + Bigram fuzzy search
export function searchStoreRules(query, { hiltonAchieved = false, jcbAchieved = false } = {}) {
  const applyDynamic = (rule) => {
    const r = {
      ...rule,
      primary: { ...rule.primary },
      secondary: { ...rule.secondary },
      third: rule.third ? { ...rule.third } : null,
      switchedNotice: '',
    };
    if (hiltonAchieved && !jcbAchieved && r.primary.dynamicSwitchToJCB && r.primary.card === 'AMEX') {
      const oldPrimary = r.primary;
      r.primary = {
        card: 'JCB',
        rate: '0.5%（JCB 100万円仕上げ優先）',
        howToPay: 'ヒルトン150万円達成済みのため、現在はJCBゴールドを優先して決済。',
        reason: 'ヒルトン150万円クリア済み。残りのJCB 100万円（ザ・プレミア年会費無料＋3,000pt）を仕上げます。',
      };
      r.secondary = {
        card: 'AMEX',
        rate: oldPrimary.rate,
        note: 'ヒルトン150万円は達成済み（通常2pt/100円は継続付与）。',
      };
      r.switchedNotice = 'ヒルトン150万円達成モード：JCB優先へ自動切替中';
    }
    return r;
  };

  const trimmed = (query || '').trim();
  if (!trimmed) {
    return STORE_RULES.filter((r) => r.quickTag).map(applyDynamic);
  }

  // Split multi-word queries (e.g. "マック 店頭", "スタバ モバイルオーダー")
  const rawTokens = trimmed.split(/[\s　]+/).filter(Boolean);
  const tokens = rawTokens.map((t) => {
    const n = normToken(t);
    const kana = romajiToHiragana(n);
    return { n, kana };
  });

  const scored = [];
  for (const rule of STORE_RULES) {
    const nameN = normToken(rule.name);
    const catN = normToken(rule.category);
    const howN = normToken(rule.primary.howToPay + ' ' + rule.primary.reason);
    const aliasesN = rule.aliases.map(normToken);

    let totalScore = 0;
    let matchedTokens = 0;

    for (const { n, kana } of tokens) {
      const forms = kana ? [n, kana] : [n];
      let best = 0;
      for (const f of forms) {
        if (!f) continue;
        if (aliasesN.some((a) => a === f) || nameN === f) {
          best = Math.max(best, 100);
        } else if (aliasesN.some((a) => a.startsWith(f)) || nameN.startsWith(f)) {
          best = Math.max(best, 86);
        } else if (aliasesN.some((a) => a.includes(f)) || nameN.includes(f)) {
          best = Math.max(best, 72);
        } else if (aliasesN.some((a) => f.includes(a) && a.length >= 2)) {
          best = Math.max(best, 64);
        } else if (catN.includes(f)) {
          best = Math.max(best, 48);
        } else if (howN.includes(f) && f.length >= 2) {
          best = Math.max(best, 38);
        } else if (f.length >= 2) {
          // Safe bigram similarity (prevents single-char false positives like "いい")
          const bg = Math.max(
            bigramScore(f, nameN),
            ...aliasesN.map((a) => bigramScore(f, a))
          );
          if (bg >= 0.5) {
            best = Math.max(best, Math.round(bg * 50));
          }
        }
      }
      if (best > 0) {
        matchedTokens++;
        totalScore += best;
      }
    }

    // Require all tokens to match if multi-token (or high score on primary token)
    if (matchedTokens === tokens.length && totalScore > 0) {
      scored.push({ score: totalScore / tokens.length, rule: applyDynamic(rule) });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) {
    const fallback = applyDynamic(STORE_RULES.find((r) => r.id === 'everyday'));
    fallback.isFallback = true;
    fallback.fallbackQuery = trimmed;
    return [fallback];
  }
  return scored.map((s) => s.rule);
}

// Comprehensive Suboptimal Payment Auditor (fixed contradictions & missing chains)
export function auditTransaction(tx) {
  if (tx.isTsumitate || tx.amount <= 0) return null;

  const m = tx.merchant || '';
  const card = tx.cardCode;
  const amt = tx.amount;

  // 1. SMBC 7% target stores paid on JCB or AMEX
  const smbc7Only = [
    'セブン-イレブン', 'ローソン', 'サイゼリヤ', 'ドトールコーヒーショップ',
    'エクセルシオール カフェ', 'セイコーマート', 'モスバーガー', 'はま寿司',
    'ココス', 'かっぱ寿司', 'ケンタッキーフライドチキン', 'しゃぶ葉'
  ];
  if (smbc7Only.some((s) => m.includes(s)) && card !== 'SMBC') {
    const curRate = card === 'AMEX' ? 0.01 : 0.005;
    return {
      severity: 'high',
      title: `${m}を${CARD_META[card]?.shortName || card}で決済`,
      expectedCard: 'SMBC',
      expectedLabel: '三井住友NL（スマホタッチ）',
      advice: '三井住友ゴールド（NL）のスマホVisaタッチ決済なら7.0%還元。',
      lossYen: Math.round(amt * (0.07 - curRate)),
      tag: '7%逃し',
    };
  }

  // 2. Ministop before 2027-02-01
  if (m.includes('ミニストップ') && card !== 'SMBC' && tx.date <= '2027-01-31') {
    return {
      severity: 'medium',
      title: `ミニストップを${CARD_META[card]?.shortName || card}で決済`,
      expectedCard: 'SMBC',
      expectedLabel: '三井住友NL（2027/1末まで）',
      advice: '2027年1月31日までは三井住友スマホタッチ7%。2月以降は対象外のためヒルトンへ。',
      lossYen: Math.round(amt * 0.065),
      tag: '7%逃し',
    };
  }

  // 3. Mobile ICOCA / Suica / PASMO charge (fixed contradiction: do NOT badge "推奨: JCB" for charging!)
  if (/モバイルICOCA|モバイルSuica|モバイルPASMO/.test(m)) {
    if (card === 'JCB' || card === 'SMBC') {
      return {
        severity: 'high',
        title: `${m}（${CARD_META[card].shortName}）`,
        expectedCard: 'AMEX',
        expectedLabel: '改札タッチ(JCB) / JR分はAmex等',
        advice: 'JCB・三井住友はポイント0%かつ年間利用額も対象外。メトロ・私鉄はJCBタッチ乗車（10%）、JR必須分は別カードへ。',
        lossYen: Math.round(amt * 0.01),
        tag: '0pt・集計外',
      };
    }
    if (card === 'AMEX') {
      return {
        severity: 'medium',
        title: `${m}（ヒルトンAmex）`,
        expectedCard: 'JCB',
        expectedLabel: '私鉄・メトロはJCBタッチ乗車',
        advice: 'Amexチャージは0pt（150万円実績補完のみ）。私鉄・メトロ乗車分はICOCAではなくJCBタッチ乗車なら10%還元。',
        lossYen: Math.round(amt * 0.01),
        tag: '0pt注意',
      };
    }
  }

  // 4. Starbucks on SMBC or JCB counter payment
  if (m.includes('スターバックス')) {
    if (card === 'SMBC' || (card === 'JCB' && tx.pointFlag !== '* 20')) {
      return {
        severity: 'medium',
        title: `スターバックスを${card === 'SMBC' ? '三井住友' : 'JCB店頭直接払い'}で決済`,
        expectedCard: 'JCB',
        expectedLabel: 'JCB（オンライン入金/MO）',
        advice: 'JCBパートナー登録＋スタバカードオンライン入金・モバイルオーダーなら10.0%還元（20倍）。',
        lossYen: Math.round(amt * 0.095),
        tag: '10%逃し',
      };
    }
  }

  // 5. Transit touch on SMBC or AMEX (after 2026-05-16)
  if (tx.category === '交通（タッチ決済・鉄道等）' && card !== 'JCB') {
    return {
      severity: 'medium',
      title: `交通タッチ決済を${CARD_META[card]?.shortName || card}で決済（${m}）`,
      expectedCard: 'JCB',
      expectedLabel: 'JCBタッチ乗車（10%）',
      advice: '対象鉄道・バスはJCBタッチ決済で10.0%還元（2027年5月15日まで）。',
      lossYen: Math.round(amt * 0.095),
      tag: '10%逃し',
    };
  }

  // 6. Uber Eats on SMBC or AMEX
  if (m === 'Uber Eats' && card !== 'JCB') {
    return {
      severity: 'low',
      title: `Uber Eatsを${CARD_META[card]?.shortName || card}で決済`,
      expectedCard: 'JCB',
      expectedLabel: 'JCB（1.5%）',
      advice: 'J-POINTパートナー登録済みJCBなら3倍（1.5%還元）。',
      lossYen: Math.round(amt * 0.01),
      tag: '特約逃し',
    };
  }

  // 7. Doutor online charge on SMBC
  if (m.includes('ドトールバリューカード')) {
    return {
      severity: 'low',
      title: 'ドトールオンラインチャージ（三井住友）',
      expectedCard: 'SMBC',
      expectedLabel: '店頭スマホタッチ（7%）',
      advice: '三井住友オンラインチャージ7%は終了済み（現在0.5%）。ドトール側プラチナ特典がなければ店頭スマホタッチが有利。',
      lossYen: Math.round(amt * 0.065),
      tag: '特典終了注意',
    };
  }

  // 8. Utilities / Tax / Medical on AMEX (half-rate 200円=1pt)
  if (card === 'AMEX' && (tx.category.startsWith('公共料金') || tx.category === '税金・ふるさと納税' || tx.category === '医療・デンタル')) {
    return {
      severity: 'high',
      title: `${tx.category}をヒルトンAmexで決済（ポイント半減）`,
      expectedCard: 'JCB',
      expectedLabel: 'JCBゴールド',
      advice: 'アメックスは公共料金・税金・医療が200円＝1ptに半減。JCBゴールドへ集約が安全。',
      lossYen: Math.round(amt * 0.005),
      tag: 'ポイント半減',
    };
  }

  return null;
}
