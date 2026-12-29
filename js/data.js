// CardPilot v2 Data Engine
// - Dynamic real-time date & auto-rolling annual cycles (zero hardcoded 2026-12-29)
// - Explicit SMBC exclusion breakdown (SBI Tsumitate / ICOCA / Jan-Apr old main vs May-Dec sub-card pace)
// - Safe deduplication preserving same-day identical purchases
// - Privacy-safe public fallback (demo_data.json) + POST-body token GAS sync

import { auditTransaction, CARD_META } from './rules.js';

const STORAGE_KEY_SETTINGS = 'cardpilot_settings_v2';
const STORAGE_KEY_EXTRA_TX = 'cardpilot_extra_tx_v2';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
  return next;
}

export function loadExtraTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXTRA_TX);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveExtraTransactions(txs) {
  localStorage.setItem(STORAGE_KEY_EXTRA_TX, JSON.stringify(txs));
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function normalizeAnyDate(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slash = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (slash) {
    return `${slash[1]}-${slash[2].padStart(2, '0')}-${slash[3].padStart(2, '0')}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return toIsoDate(d);
  }
  return s.slice(0, 10);
}

// Compute active 12-month cycle covering `refDate` given cycle start month/day
export function computeRollingCycle(refDate, startMonth, startDay) {
  const y = refDate.getFullYear();
  let start = new Date(y, startMonth - 1, startDay);
  if (refDate < start) {
    start = new Date(y - 1, startMonth - 1, startDay);
  }
  const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate() - 1);
  return { cycleStart: toIsoDate(start), cycleEnd: toIsoDate(end) };
}

// Safe merge that preserves genuine same-day duplicate purchases (e.g. 2x Lawson coffee)
function mergeUniqueTransactions(baseList, addList) {
  const seenIds = new Set(baseList.filter((t) => t.id).map((t) => t.id));
  // Count occurrences per content signature in baseList
  const baseSigCounts = new Map();
  const sigOf = (t) => `${t.date}|${t.cardCode}|${t.amount}|${t.rawMerchant || t.merchant}`;
  for (const t of baseList) {
    const s = sigOf(t);
    baseSigCounts.set(s, (baseSigCounts.get(s) || 0) + 1);
  }

  const addSigSeen = new Map();
  const out = [...baseList];

  for (const t of addList) {
    if (t.id && seenIds.has(t.id)) continue;
    const s = sigOf(t);
    const seenInAdd = (addSigSeen.get(s) || 0) + 1;
    addSigSeen.set(s, seenInAdd);
    // Only skip if addList hasn't exceeded baseList's occurrence count for this signature
    if (seenInAdd <= (baseSigCounts.get(s) || 0)) continue;

    if (t.id) seenIds.add(t.id);
    out.push(t);
  }

  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}

export async function loadAppData() {
  const settings = loadSettings();
  let payload = null;
  let dataSource = 'demo';

  // Local server has live_data.json / seed_data.json; Public GitHub Pages ONLY ships demo_data.json
  const candidates = [
    { url: './data/live_data.json', src: 'local' },
    { url: './data/seed_data.json', src: 'local' },
    { url: './data/demo_data.json', src: 'demo' },
  ];
  for (const c of candidates) {
    try {
      const res = await fetch(c.url, { cache: 'no-store' });
      if (res.ok) {
        payload = await res.json();
        dataSource = payload.isDemo ? 'demo' : c.src;
        break;
      }
    } catch {
      // continue
    }
  }

  if (!payload) {
    throw new Error('初期データの読み込みに失敗しました。');
  }

  let gasStatus = {
    synced: false,
    isDemo: dataSource === 'demo',
    message: dataSource === 'demo'
      ? 'デモ表示（個人データは非公開・端末内CSVまたはGAS同期で表示）'
      : 'ローカル実績データを表示中',
    amexLatestTotal: null,
  };

  // Private GAS sync via POST text/plain body (no token in URL!)
  if (settings.gasApiUrl && settings.gasApiToken) {
    try {
      const res = await fetch(settings.gasApiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: settings.gasApiToken }),
        cache: 'no-store',
      });
      if (res.ok) {
        const cloud = await res.json();
        if (!cloud.error) {
          const normalizedCloudTx = (Array.isArray(cloud.transactions) ? cloud.transactions : []).map((t) => ({
            ...t,
            date: normalizeAnyDate(t.date),
            amount: Number(t.amount) || 0,
            isTsumitate: Boolean(t.isTsumitate) || /SBI証券|ＳＢＩ証券/.test(String(t.merchant || '')),
          }));
          if (dataSource === 'demo') {
            payload.transactions = [];
            gasStatus.isDemo = false;
          }
          if (normalizedCloudTx.length > 0) {
            payload.transactions = mergeUniqueTransactions(payload.transactions, normalizedCloudTx);
          }
          if (cloud.amexLatestTotal != null) {
            gasStatus.amexLatestTotal = Number(cloud.amexLatestTotal);
          }
          gasStatus.synced = true;
          gasStatus.message = `GAS同期済み（${payload.transactions.length}件 / ${cloud.updatedAt || '最新'}）`;
        } else {
          gasStatus.message = `GAS認証エラー（${cloud.error}）：トークンを確認してください`;
        }
      } else {
        gasStatus.message = `GAS応答エラー（HTTP ${res.status}）：デプロイ設定（アクセスできるユーザー：全員）を確認`;
      }
    } catch (err) {
      gasStatus.message = `GAS接続エラー：URL・デプロイ設定（全員）を確認してください`;
    }
  }

  // Merge locally imported CSV/JSON transactions (replaces demo data if user imported real CSV on GitHub Pages)
  const extra = loadExtraTransactions();
  if (extra.length > 0) {
    if (gasStatus.isDemo) {
      payload.transactions = [...extra].sort((a, b) => (a.date < b.date ? 1 : -1));
      gasStatus.isDemo = false;
      gasStatus.message = `端末内インポートデータ表示中（${extra.length}件）`;
    } else {
      payload.transactions = mergeUniqueTransactions(payload.transactions, extra);
    }
  }

  return {
    config: payload.config,
    transactions: payload.transactions,
    settings,
    gasStatus,
  };
}

export function computeDashboardMetrics(appData, viewMode = 'current') {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = toIsoDate(today);
  const recent60Cutoff = toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 60));

  const allTx = appData.transactions;
  const realTx = allTx.filter((t) => !t.isTsumitate);

  const cycleDefaults = {
    SMBC: { startMonth: 5, startDay: 1 },
    JCB: { startMonth: 12, startDay: 16 },
    AMEX: { startMonth: 5, startDay: 5 },
  };
  const customCycles = (appData.settings && appData.settings.customCycles) || {};

  const cardSummaries = {};
  for (const code of ['SMBC', 'JCB', 'AMEX']) {
    const cfg = appData.config.cards[code];
    const def = cycleDefaults[code];
    const cust = customCycles[code] || {};
    const startMonth = Number(cust.startMonth) || cfg.cycleStartMonth || def.startMonth;
    const startDay = Number(cust.startDay) || cfg.cycleStartDay || def.startDay;

    let cycleStart;
    let cycleEnd;
    if (viewMode === 'year2026') {
      if (code === 'JCB') {
        cycleStart = '2025-12-16';
        cycleEnd = '2026-12-15';
      } else if (code === 'AMEX') {
        cycleStart = '2026-05-05';
        cycleEnd = '2027-05-04';
      } else {
        cycleStart = '2026-05-01';
        cycleEnd = '2027-04-30';
      }
    } else {
      const rolling = computeRollingCycle(today, startMonth, startDay);
      cycleStart = rolling.cycleStart;
      cycleEnd = rolling.cycleEnd;
    }

    const startD = parseIso(cycleStart);
    const endD = parseIso(cycleEnd);
    const totalDays = Math.max(1, Math.round((endD - startD) / 86400000) + 1);
    const elapsedDays = Math.max(1, Math.min(totalDays, Math.round((today - startD) / 86400000) + 1));
    const daysLeft = Math.max(0, Math.round((endD - today) / 86400000));

    const inCycle = allTx.filter(
      (t) => t.cardCode === code && t.date >= cycleStart && t.date <= cycleEnd
    );

    const excludedTsumitate = inCycle
      .filter((t) => t.isTsumitate)
      .reduce((s, t) => s + t.amount, 0);

    const excludedIcoca = inCycle
      .filter((t) => !t.isTsumitate && (cfg.excludeCategories || []).includes(t.category))
      .reduce((s, t) => s + t.amount, 0);

    const eligibleTx = inCycle.filter(
      (t) => !t.isTsumitate && !(cfg.excludeCategories || []).includes(t.category)
    );

    const grossTotal = inCycle.reduce((s, t) => s + t.amount, 0);
    let currentAmount = eligibleTx.reduce((s, t) => s + t.amount, 0);

    // Official verified 2026 MyJCB total (201万円) only when viewing 2026 review & real data
    let isOfficial = false;
    if (viewMode === 'year2026' && code === 'JCB' && !appData.gasStatus.isDemo && cfg.officialOverride) {
      currentAmount = cfg.officialOverride;
      isOfficial = true;
    }
    // Apply live GAS Amex running total ONLY in current cycle mode (never pollute 2026 historical view)
    if (viewMode === 'current' && code === 'AMEX' && appData.gasStatus.amexLatestTotal != null) {
      currentAmount = Math.max(currentAmount, appData.gasStatus.amexLatestTotal);
    }

    // Extra transparency metrics per card
    const extraBreakdown = {};
    if (code === 'SMBC') {
      // Explicitly separate Jan-Apr old main-card spend vs May-Dec sub-card steady pace!
      const smbc7Set = new Set([
        'セブン-イレブン', 'ローソン', 'サイゼリヤ', 'ドトールコーヒーショップ',
        'エクセルシオール カフェ', 'セイコーマート', 'ミニストップ'
      ]);
      const oldMainJanApr = eligibleTx
        .filter((t) => t.date >= '2026-01-01' && t.date < '2026-05-01')
        .reduce((s, t) => s + t.amount, 0);
      const subPhaseMayDec = eligibleTx
        .filter((t) => t.date >= '2026-05-01' && t.date <= '2026-12-31')
        .reduce((s, t) => s + t.amount, 0);
      const smbc7Annual = allTx
        .filter((t) => !t.isTsumitate && smbc7Set.has(t.merchant) && t.date >= '2026-01-01' && t.date <= '2026-12-31')
        .reduce((s, t) => s + t.amount, 0);
      const softbankMonthly = 8674; // Observed Aug-Nov 2026 avg
      const subMonthlyPace = subPhaseMayDec > 0 ? Math.round(subPhaseMayDec / 8) : Math.round(currentAmount / Math.max(1, elapsedDays / 30.4));
      extraBreakdown.oldMainJanApr = oldMainJanApr;
      extraBreakdown.subPhaseMayDec = subPhaseMayDec;
      extraBreakdown.subAnnualized = Math.round(subMonthlyPace * 12);
      extraBreakdown.smbc7OnlyAnnual = smbc7Annual;
      extraBreakdown.withSoftBankAnnual = smbc7Annual + softbankMonthly * 12;
    } else if (code === 'JCB') {
      extraBreakdown.oneBankAmount = eligibleTx
        .filter((t) => t.merchant.includes('ワンバンク'))
        .reduce((s, t) => s + t.amount, 0);
    } else if (code === 'AMEX') {
      extraBreakdown.halfRateAmount = eligibleTx
        .filter((t) => t.category.startsWith('公共料金') || t.category === '税金・ふるさと納税' || t.category === '医療・デンタル')
        .reduce((s, t) => s + t.amount, 0);
      extraBreakdown.zeroPtChargeAmount = eligibleTx
        .filter((t) => t.category === '交通系ICチャージ' || t.category === '電子マネー・プリペイドチャージ')
        .reduce((s, t) => s + t.amount, 0);
    }

    const target = cfg.targetAmount;
    const remaining = Math.max(0, target - currentAmount);
    const pct = target > 0 ? Math.min(100, Math.round((currentAmount / target) * 1000) / 10) : 0;

    // Realistic forecast logic (fixes JCB inflated early-cycle & SMBC sub-card risk)
    let projectedTotal = currentAmount;
    let forecastBasis = '';
    if (daysLeft === 0) {
      projectedTotal = currentAmount;
      forecastBasis = '集計期間終了（実績値）';
    } else if (code === 'SMBC') {
      // Honest sub-card pace forecast (excludes Jan-Apr old main spend & excludes SBI Tsumitate!)
      const steadyAnnual = extraBreakdown.subAnnualized > 0 ? extraBreakdown.subAnnualized : Math.round((currentAmount / elapsedDays) * totalDays);
      if (elapsedDays > 300) {
        projectedTotal = currentAmount;
        forecastBasis = `SBI積立(¥${excludedTsumitate.toLocaleString()})除外済。来期サブ運用試算：約¥${steadyAnnual.toLocaleString()}/年`;
      } else {
        projectedTotal = Math.round(currentAmount + (steadyAnnual / 365) * daysLeft);
        forecastBasis = `SBI積立除外・サブ運用ペース（年約¥${steadyAnnual.toLocaleString()}）で試算`;
      }
    } else if (code === 'JCB' && elapsedDays < 45) {
      // Use steady JCB baseline (fixed bills + OneBank + partner spend ~¥60k/mo) instead of 2026 main-card spend
      const steadyJcbMonthly = 60000;
      projectedTotal = Math.round(currentAmount + steadyJcbMonthly * (daysLeft / 30.4));
      forecastBasis = `新期開始直後のため固定費＋ワンバンク定常枠（月約¥60,000）で保守試算`;
    } else {
      const dailyPace = currentAmount / elapsedDays;
      projectedTotal = Math.round(dailyPace * totalDays);
      forecastBasis = `現ペース（月約¥${Math.round(dailyPace * 30.4).toLocaleString()}）で着地予測`;
    }

    const monthsLeft = Math.max(0.5, daysLeft / 30.4);
    const neededPerMonth = remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0;

    let statusBadge = 'on_track';
    if (remaining === 0) statusBadge = 'achieved';
    else if (projectedTotal < target * 0.95) statusBadge = 'warning';

    // Build 12-month sliding series anchored to this card's exact cycle start month
    const slidingMonths = [];
    const sDate = parseIso(cycleStart);
    for (let i = 0; i < 12; i++) {
      const d = new Date(sDate.getFullYear(), sDate.getMonth() + i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const mAmt = eligibleTx
        .filter((t) => t.date.slice(0, 7) === ym)
        .reduce((s, t) => s + t.amount, 0);
      slidingMonths.push({ ym, amount: mAmt, isFuture: ym > todayIso.slice(0, 7) });
    }

    cardSummaries[code] = {
      ...cfg,
      meta: CARD_META[code],
      startMonth,
      startDay,
      cycleStart,
      cycleEnd,
      daysLeft,
      elapsedDays,
      totalDays,
      grossTotal,
      currentAmount,
      excludedTsumitate,
      excludedIcoca,
      isOfficial,
      target,
      remaining,
      pct,
      projectedTotal,
      forecastBasis,
      neededPerMonth,
      statusBadge,
      txCount: eligibleTx.length,
      extraBreakdown,
      slidingMonths,
    };
  }

  // Suboptimal alerts
  const alerts = [];
  for (const tx of realTx) {
    const issue = auditTransaction(tx);
    if (issue) alerts.push({ ...tx, issue });
  }
  alerts.sort((a, b) => (a.date < b.date ? 1 : -1));
  const totalOpportunityLoss = alerts.reduce((s, a) => s + a.issue.lossYen, 0);

  // Monthly totals (non-tsumitate)
  const monthlyMap = {};
  for (const tx of realTx) {
    const ym = tx.date.slice(0, 7);
    if (!monthlyMap[ym]) monthlyMap[ym] = { ym, SMBC: 0, JCB: 0, AMEX: 0, total: 0 };
    if (monthlyMap[ym][tx.cardCode] != null) {
      monthlyMap[ym][tx.cardCode] += tx.amount;
      monthlyMap[ym].total += tx.amount;
    }
  }
  const monthlySeries = Object.values(monthlyMap).sort((a, b) => (a.ym < b.ym ? -1 : 1));

  const totalRealSpend = realTx.reduce((s, t) => s + t.amount, 0);
  const totalTsumitate = allTx.filter((t) => t.isTsumitate).reduce((s, t) => s + t.amount, 0);

  const hiltonAchieved = cardSummaries.AMEX.remaining === 0;
  const jcbAchieved = cardSummaries.JCB.remaining === 0;
  let recommendedMainCard = 'AMEX';
  let recommendedMainReason = `ヒルトン150万円まで残り ¥${cardSummaries.AMEX.remaining.toLocaleString()}（締日まで${cardSummaries.AMEX.daysLeft}日）`;
  if (hiltonAchieved && !jcbAchieved) {
    recommendedMainCard = 'JCB';
    recommendedMainReason = `ヒルトン150万円達成済。JCB100万円（残り ¥${cardSummaries.JCB.remaining.toLocaleString()}）へ切替推奨`;
  } else if (hiltonAchieved && jcbAchieved) {
    recommendedMainCard = 'AMEX';
    recommendedMainReason = '全目標達成済み。日常決済は高還元カードを維持';
  }

  return {
    todayIso,
    recent60Cutoff,
    cardSummaries,
    alerts,
    totalOpportunityLoss,
    monthlySeries,
    totalRealSpend,
    totalTsumitate,
    hiltonAchieved,
    jcbAchieved,
    recommendedMainCard,
    recommendedMainReason,
  };
}

export function formatYen(n) {
  return `¥${Math.round(n || 0).toLocaleString('ja-JP')}`;
}

export function formatYenParts(n) {
  return `<span class="yen-sym">¥</span>${Math.round(n || 0).toLocaleString('ja-JP')}`;
}

// Group identical suboptimal alerts (same title + cardCode) into clean summary cards
export function groupAlerts(alerts) {
  const map = new Map();
  for (const a of alerts) {
    const key = `${a.cardCode}|${a.issue.title}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        cardCode: a.cardCode,
        issue: a.issue,
        count: 0,
        totalAmount: 0,
        totalLoss: 0,
        latestDate: a.date,
        items: [],
      });
    }
    const g = map.get(key);
    g.count++;
    g.totalAmount += a.amount;
    g.totalLoss += a.issue.lossYen;
    if (a.date > g.latestDate) g.latestDate = a.date;
    g.items.push(a);
  }
  const sevRank = { high: 0, medium: 1, low: 2 };
  return [...map.values()].sort((a, b) => {
    if (b.totalLoss !== a.totalLoss) return b.totalLoss - a.totalLoss;
    const sd = (sevRank[a.issue.severity] ?? 9) - (sevRank[b.issue.severity] ?? 9);
    if (sd !== 0) return sd;
    return a.latestDate < b.latestDate ? 1 : -1;
  });
}
