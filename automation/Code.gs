/**
 * CardPilot v2 Google Apps Script (GAS)
 * - パスワード保存ゼロ・Gmail自動アーカイブ（CardAutoLogラベル）から毎日自動集計
 * - 毎月1日 朝8時に「目標進捗・着地予測・うっかり決済アラート」を自動メール通知
 * - トークンをURLに出さない POST JSON API (doPost) で PC / スマホ（GitHub Pages）へ安全に同期
 *
 * 【初期設定手順】
 * 1. 新規Googleスプレッドシート作成 →「拡張機能」→「Apps Script」に貼り付け
 * 2. 下の CONFIG.API_TOKEN を推測されにくい合言葉（20文字以上推奨）へ変更
 * 3. 関数「setupTriggers」を選んで1回実行（権限許可）
 * 4. 「デプロイ」→「新しいデプロイ」→「ウェブアプリ」（アクセスできるユーザー：全員）のURLをアプリに設定
 */

const CONFIG = {
  LABEL_INBOX: 'CardAutoLog',
  LABEL_DONE: 'CardAutoLog/Processed',
  API_TOKEN: 'REPLACE_WITH_YOUR_SECRET_TOKEN',
  CARDS: {
    SMBC: { name: '三井住友ゴールド（NL）', target: 100000, startMonth: 1, startDay: 1 },
    JCB:  { name: 'JCBゴールド（ザ・プレミア）', target: 1000000, startMonth: 12, startDay: 16 },
    AMEX: { name: 'ヒルトン・アメックス', target: 1500000, startMonth: 5, startDay: 1 },
  },
};

function computeCycle_(refDate, startMonth, startDay) {
  const y = refDate.getFullYear();
  let start = new Date(y, startMonth - 1, startDay);
  if (refDate < start) start = new Date(y - 1, startMonth - 1, startDay);
  const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate() - 1);
  return {
    start: Utilities.formatDate(start, 'Asia/Tokyo', 'yyyy-MM-dd'),
    end: Utilities.formatDate(end, 'Asia/Tokyo', 'yyyy-MM-dd'),
  };
}

function getOrCreateSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let txSheet = ss.getSheetByName('Transactions');
  if (!txSheet) {
    txSheet = ss.insertSheet('Transactions');
    txSheet.appendRow(['id', 'date', 'cardCode', 'merchant', 'amount', 'category', 'sourceMsgId', 'createdAt']);
  }
  let amexSheet = ss.getSheetByName('AmexSnapshots');
  if (!amexSheet) {
    amexSheet = ss.insertSheet('AmexSnapshots');
    amexSheet.appendRow(['date', 'reportedTotal', 'sourceMsgId', 'createdAt']);
  }
  return { txSheet, amexSheet };
}

function getOrCreateLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

/**
 * 毎日自動実行：GmailのCardAutoLogメールをパースしてスプレッドシートへ追記
 */
function syncCardEmails() {
  const { txSheet, amexSheet } = getOrCreateSheets_();
  const doneLabel = getOrCreateLabel_(CONFIG.LABEL_DONE);
  const threads = GmailApp.search(`label:${CONFIG.LABEL_INBOX} -label:${CONFIG.LABEL_DONE}`, 0, 50);

  const existingIds = new Set(
    txSheet.getDataRange().getValues().slice(1).map((r) => String(r[6]))
  );
  const existingAmexIds = new Set(
    amexSheet.getDataRange().getValues().slice(1).map((r) => String(r[2]))
  );

  for (const thread of threads) {
    for (const msg of thread.getMessages()) {
      const msgId = msg.getId();
      const from = msg.getFrom().toLowerCase();
      const subject = msg.getSubject();
      const body = msg.getPlainBody();
      const msgDate = Utilities.formatDate(msg.getDate(), 'Asia/Tokyo', 'yyyy-MM-dd');

      if ((from.includes('vpass.ne.jp') || subject.includes('三井住友')) && !existingIds.has(msgId)) {
        const parsed = parseSmbcAlert_(body, msgDate);
        if (parsed) {
          txSheet.appendRow([
            'gas_' + msgId, parsed.date, 'SMBC', parsed.merchant, parsed.amount,
            guessCategory_(parsed.merchant), msgId, new Date().toISOString()
          ]);
        }
      } else if (from.includes('jcb.co.jp') && !existingIds.has(msgId)) {
        const parsed = parseJcbAlert_(body, msgDate);
        if (parsed) {
          txSheet.appendRow([
            'gas_' + msgId, parsed.date, 'JCB', parsed.merchant, parsed.amount,
            guessCategory_(parsed.merchant), msgId, new Date().toISOString()
          ]);
        }
      } else if (from.includes('americanexpress') && !existingAmexIds.has(msgId)) {
        const total = parseAmexSummary_(subject, body);
        if (total != null) {
          amexSheet.appendRow([msgDate, total, msgId, new Date().toISOString()]);
        }
      }
    }
    thread.addLabel(doneLabel);
  }
}

function parseSmbcAlert_(body, fallbackDate) {
  const dateM = body.match(/(\d{4})[\/年](\d{1,2})[\/月](\d{1,2})/);
  const amtM = body.match(/利用金額[：:\s]*([0-9,]+)\s*円/) || body.match(/([0-9,]+)\s*円/);
  const merchM = body.match(/利用先[：:\s]*([^\r\n]+)/) || body.match(/加盟店[：:\s]*([^\r\n]+)/);
  if (!amtM) return null;
  const date = dateM
    ? `${dateM[1]}-${dateM[2].padStart(2, '0')}-${dateM[3].padStart(2, '0')}`
    : fallbackDate;
  return { date, amount: Number(amtM[1].replace(/,/g, '')), merchant: merchM ? merchM[1].trim() : '三井住友カード利用' };
}

function parseJcbAlert_(body, fallbackDate) {
  const dateM = body.match(/(\d{4})[\/年](\d{1,2})[\/月](\d{1,2})/);
  const amtM = body.match(/ご利用金額[：:\s]*([0-9,]+)\s*円/) || body.match(/([0-9,]+)\s*円/);
  const merchM = body.match(/ご利用先[：:\s]*([^\r\n]+)/) || body.match(/加盟店名[：:\s]*([^\r\n]+)/);
  if (!amtM) return null;
  const date = dateM
    ? `${dateM[1]}-${dateM[2].padStart(2, '0')}-${dateM[3].padStart(2, '0')}`
    : fallbackDate;
  return { date, amount: Number(amtM[1].replace(/,/g, '')), merchant: merchM ? merchM[1].trim() : 'JCBカード利用' };
}

function parseAmexSummary_(subject, body) {
  if (!subject.includes('ご利用金額のお知らせ')) return null;
  const m = body.match(/(?:現在のご利用金額|ご利用金額合計)[：:\s¥￥]*([0-9,]+)\s*円?/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

function guessCategory_(merchant) {
  if (/SBI証券/.test(merchant)) return '投資・クレカ積立';
  if (/セブン|ローソン|ファミリーマート|ミニストップ/.test(merchant)) return 'コンビニ';
  if (/モバイルICOCA|モバイルSuica|モバイルPASMO/.test(merchant)) return '交通系ICチャージ';
  if (/ワンバンク/.test(merchant)) return '電子マネー・プリペイドチャージ';
  if (/ガスト|サイゼリヤ|ドトール|スターバックス|マクドナルド|吉野家|すき家/.test(merchant)) return 'カフェ・飲食';
  if (/オクトパス|関西電力|東京電力|大阪ガス|大ガス|水道/.test(merchant)) return '公共料金';
  if (/さとふる|ふるなび|ふるさと/.test(merchant)) return '税金・ふるさと納税';
  if (/病院|歯科|クリニック|薬局/.test(merchant)) return '医療・デンタル';
  return '自動取得（Gmail）';
}

function auditRow_(cardCode, merchant, category, amount) {
  if (/セブン|ローソン|サイゼリヤ|ドトール|エクセルシオール|モスバーガー|はま寿司|ココス/.test(merchant) && cardCode !== 'SMBC') {
    return `${merchant}（¥${amount.toLocaleString()}）を${cardCode}で決済 → 三井住友スマホタッチで7%還元`;
  }
  if (/モバイルICOCA|モバイルSuica|モバイルPASMO/.test(merchant) && (cardCode === 'JCB' || cardCode === 'SMBC')) {
    return `${merchant}（¥${amount.toLocaleString()}）を${cardCode}で実行 → 0ptかつ年間集計対象外`;
  }
  if (/スターバックス/.test(merchant) && cardCode === 'SMBC') {
    return `スタバ（¥${amount.toLocaleString()}）を三井住友で決済 → JCBオンライン入金・モバイルオーダーで10%還元`;
  }
  if (cardCode === 'AMEX' && (/公共料金|税金|医療/.test(category))) {
    return `${merchant}（¥${amount.toLocaleString()}）をヒルトンAmexで決済 → ポイント半減対象のためJCB推奨`;
  }
  return null;
}

/**
 * 毎月1日 朝8時に自動実行：進捗＆うっかり決済ダイジェストを自分宛に送信
 */
function sendMonthlyDigest() {
  syncCardEmails();
  const { txSheet, amexSheet } = getOrCreateSheets_();
  const rows = txSheet.getDataRange().getValues().slice(1);
  const amexRows = amexSheet.getDataRange().getValues().slice(1);

  const now = new Date();
  const lastYm = Utilities.formatDate(new Date(now.getFullYear(), now.getMonth() - 1, 1), 'Asia/Tokyo', 'yyyy-MM');

  const cycles = {};
  const totals = { SMBC: 0, JCB: 0, AMEX: 0 };
  const excludedSmbcTsumitate = { amt: 0 };
  const alerts = [];

  for (const code of ['SMBC', 'JCB', 'AMEX']) {
    const c = CONFIG.CARDS[code];
    cycles[code] = computeCycle_(now, c.startMonth, c.startDay);
  }

  for (const r of rows) {
    const [, date, cardCode, merchant, amount, category] = r;
    const amt = Number(amount) || 0;
    const mStr = String(merchant);
    const catStr = String(category);
    const cy = cycles[cardCode];

    if (cy && date >= cy.start && date <= cy.end) {
      if (cardCode === 'SMBC' && /SBI証券/.test(mStr)) {
        excludedSmbcTsumitate.amt += amt;
      } else if (!/モバイルICOCA|モバイルSuica|モバイルPASMO/.test(mStr)) {
        totals[cardCode] = (totals[cardCode] || 0) + amt;
      }
    }
    if (String(date).startsWith(lastYm)) {
      const warn = auditRow_(cardCode, mStr, catStr, amt);
      if (warn) alerts.push(`- ${date}: ${warn}`);
    }
  }

  if (amexRows.length > 0) {
    totals.AMEX = Math.max(totals.AMEX, Number(amexRows[amexRows.length - 1][1]) || 0);
  }

  const lines = [
    `CardPilot 月次レポート（${lastYm}）`,
    '',
    '【年間目標 進捗状況】',
  ];
  for (const code of ['AMEX', 'JCB', 'SMBC']) {
    const cfg = CONFIG.CARDS[code];
    const cy = cycles[code];
    const cur = totals[code] || 0;
    const rem = Math.max(0, cfg.target - cur);
    const pct = Math.min(100, Math.round((cur / cfg.target) * 100));
    let extra = '';
    if (code === 'SMBC') extra = `（SBI積立 ¥${excludedSmbcTsumitate.amt.toLocaleString()} は除外済み）`;
    lines.push(`・${cfg.name}: ¥${cur.toLocaleString()} / ¥${cfg.target.toLocaleString()} (${pct}%) 残り ¥${rem.toLocaleString()} [締日 ${cy.end}] ${extra}`);
  }

  lines.push('', `【${lastYm} の見直し対象決済（${alerts.length}件）】`);
  if (alerts.length === 0) {
    lines.push('該当なし（最適なカード選択を維持できています）');
  } else {
    alerts.forEach((a) => lines.push(a));
  }

  lines.push(
    '',
    '【今月のApple Payメインカード推奨】',
    totals.AMEX >= 1500000
      ? 'ヒルトン150万円達成済み：Apple PayメインをJCBゴールドへ切替推奨'
      : 'ヒルトン150万円修行中：Apple Payメインはヒルトン・アメックスを維持'
  );

  MailApp.sendEmail({
    to: Session.getActiveUser().getEmail(),
    subject: `[CardPilot] ${lastYm} 進捗・見直しレポート`,
    body: lines.join('\n'),
  });
}

/**
 * 安全な同期API：トークンをURLではなくPOSTボディで検証（デフォルト未変更時は必ず拒否）
 */
function doPost(e) {
  let req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch {
    req = {};
  }

  if (!CONFIG.API_TOKEN || CONFIG.API_TOKEN === 'REPLACE_WITH_YOUR_SECRET_TOKEN' || req.token !== CONFIG.API_TOKEN) {
    return ContentService.createTextOutput(JSON.stringify({ error: 'Unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const { txSheet, amexSheet } = getOrCreateSheets_();
  const rows = txSheet.getDataRange().getValues().slice(1);
  const amexRows = amexSheet.getDataRange().getValues().slice(1);

  const transactions = rows.map((r) => ({
    id: String(r[0]),
    date: String(r[1]),
    cardCode: String(r[2]),
    cardName: CONFIG.CARDS[r[2]] ? CONFIG.CARDS[r[2]].name : String(r[2]),
    merchant: String(r[3]),
    rawMerchant: String(r[3]),
    category: String(r[5]),
    amount: Number(r[4]) || 0,
    paymentMethod: 'Gmail自動取得',
    pointFlag: '',
    isTsumitate: /SBI証券/.test(String(r[3])),
    isAmbiguous: false,
    status: 'confirmed',
  }));

  const amexLatestTotal = amexRows.length > 0 ? Number(amexRows[amexRows.length - 1][1]) : null;
  const payload = {
    updatedAt: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm'),
    amexLatestTotal,
    transactions,
  };

  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'CardPilot API active (use POST with token)' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncCardEmails').timeBased().everyDays(1).atHour(7).create();
  ScriptApp.newTrigger('sendMonthlyDigest').timeBased().onMonthDay(1).atHour(8).create();
  getOrCreateLabel_(CONFIG.LABEL_INBOX);
  getOrCreateLabel_(CONFIG.LABEL_DONE);
  getOrCreateSheets_();
}
