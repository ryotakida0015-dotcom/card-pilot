import { icon } from './icons.js';
import { CARD_META, STORE_RULES, searchStoreRules, auditTransaction } from './rules.js';
import { loadAppData, computeDashboardMetrics, formatYen, formatYenParts, groupAlerts, saveSettings, saveExtraTransactions, loadExtraTransactions } from './data.js';

let appData = null;
let metrics = null;
let viewMode = 'current';
let activeCategory = 'ALL';
let chartScope = 'ALL';

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

function syncThemeColor(theme) {
  const meta = $('metaThemeColor');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0d1117' : '#f6f7f9');
  $('themeToggleBtn').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 16);
}

function initIconsAndTheme() {
  $('brandIcon').innerHTML = icon('card', 16);
  $('overviewSearchIco').innerHTML = icon('search', 16);
  $('fullSearchIco').innerHTML = icon('search', 16);
  $('ovSearchClear').innerHTML = icon('x', 14);
  $('fullSearchClear').innerHTML = icon('x', 14);
  $('closeUploadDialog').innerHTML = icon('x', 16);
  $('dropzoneIcon').innerHTML = icon('upload', 26);

  document.querySelectorAll('#sideNav .left[data-ico]').forEach((el) => {
    el.innerHTML = `${icon(el.dataset.ico, 16)}<span>${escapeHtml(el.textContent)}</span>`;
  });

  const saved = localStorage.getItem('cardpilot_theme_v2') || 'light';
  document.documentElement.dataset.theme = saved;
  syncThemeColor(saved);

  $('themeToggleBtn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('cardpilot_theme_v2', next);
    syncThemeColor(next);
  });
}

function switchSection(secId, title) {
  document.querySelectorAll('.pc-section').forEach((s) => s.classList.toggle('active', s.id === `sec-${secId}`));
  document.querySelectorAll('.side-nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.section === secId));
  $('topbarTitle').textContent = title;
}

function renderAll() {
  metrics = computeDashboardMetrics(appData, viewMode);

  $('sideSyncStatus').textContent = appData.gasStatus.message;
  $('demoBanner').style.display = appData.gasStatus.isDemo ? 'flex' : 'none';
  const groupedAll = groupAlerts(metrics.alerts);
  $('sideAlertBadge').textContent = String(groupedAll.length);
  $('sideAlertBadge').style.display = groupedAll.length > 0 ? 'inline-block' : 'none';

  const modeLbl = $('finderModeLabel');
  if (metrics.hiltonAchieved && !metrics.jcbAchieved) {
    modeLbl.textContent = 'ヒルトン150万円達成済：JCB優先モード';
    modeLbl.className = 'status-label achieved';
  } else {
    modeLbl.textContent = 'ヒルトン150万円修行中（標準最適化）';
    modeLbl.className = 'status-label on_track';
  }

  renderMainDirective();
  renderOverviewQuickChips();
  renderOverviewSearch($('ovSearchInput').value);
  renderKpiCards();
  renderMonthlyChart();
  renderAlerts();
  renderCategoryChips();
  renderFullFinder($('fullSearchInput').value);
  populateMonthFilter();
  renderTxTable();
}

function renderMainDirective() {
  const m = CARD_META[metrics.recommendedMainCard];
  $('mainCardDirective').innerHTML = `
    <div>
      <div class="directive-eyebrow">現在のApple Payメイン推奨カード</div>
      <div class="directive-main" style="margin-top:6px;">
        <span class="tag ${m.code}"><span class="dot"></span>${escapeHtml(m.badge)}</span>
        <span class="directive-card-title">${escapeHtml(m.name)}</span>
      </div>
      <div class="directive-desc num" style="margin-top:6px;">${escapeHtml(metrics.recommendedMainReason)}</div>
    </div>
    <div class="directive-rules">
      <div class="directive-rule-line">
        <span>セブン・ローソン・サイゼ・ドトール</span>
        <span class="tag SMBC"><span class="dot"></span>三井住友 7%</span>
      </div>
      <div class="directive-rule-line">
        <span>改札タッチ・ガスト・スタバ(アプリ)</span>
        <span class="tag JCB"><span class="dot"></span>JCB 10%</span>
      </div>
      <div class="directive-rule-line">
        <span>固定費・ワンバンク（共同口座）</span>
        <span class="tag JCB"><span class="dot"></span>JCB 自動</span>
      </div>
      <div class="directive-rule-line">
        <span>スマホ代（ソフトバンク）</span>
        <span class="tag SMBC"><span class="dot"></span>三井住友 自動</span>
      </div>
      <div class="directive-rule-line">
        <span>Amazon（通常・Prime Day）</span>
        <span class="tag AMAZON"><span class="dot"></span>Amazon MC</span>
      </div>
    </div>
  `;
}

function renderOverviewQuickChips() {
  const chips = ['ガスト', 'セブン', 'ローソン', 'スタバ', 'マック', '改札', 'コストコ', 'ウエルシア', 'Amazon', '公共料金'];
  const wrap = $('ovQuickChips');
  wrap.innerHTML = chips.map((c) => `<button type="button" class="chip" data-q="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('ovSearchInput').value = btn.dataset.q;
      $('ovSearchClear').classList.add('visible');
      renderOverviewSearch(btn.dataset.q);
    });
  });
}

function getHistStats(rule) {
  if (appData.gasStatus.isDemo || !rule.merchantMatch || rule.merchantMatch.length === 0) return null;
  const matched = appData.transactions.filter((t) => !t.isTsumitate && rule.merchantMatch.includes(t.merchant));
  if (matched.length === 0) return null;
  return { count: matched.length, amount: matched.reduce((s, t) => s + t.amount, 0) };
}

function buildStoreCardHtml(r) {
  const pMeta = CARD_META[r.primary.card];
  const sMeta = CARD_META[r.secondary.card];
  const tMeta = r.third ? CARD_META[r.third.card] : null;
  const hist = getHistStats(r);

  return `
    <article class="store-item">
      ${r.isFallback ? `<div style="font-size:11.5px;color:var(--amex);font-weight:600;">「${escapeHtml(r.fallbackQuery)}」は特約対象外のため標準ルールを表示</div>` : ''}
      ${r.switchedNotice ? `<div style="font-size:11.5px;color:var(--ok);font-weight:600;">${escapeHtml(r.switchedNotice)}</div>` : ''}
      <div class="store-item-head">
        <div>
          <div class="store-item-name">${escapeHtml(r.name)}</div>
          <div class="store-item-cat">${escapeHtml(r.category)}</div>
        </div>
        <span class="tag ${pMeta.code}"><span class="dot"></span>1位 ${escapeHtml(pMeta.shortName)}</span>
      </div>

      <div class="store-primary-box">
        <div class="store-primary-row">
          <span style="font-size:11.5px;color:var(--ink-muted);font-weight:600;">最優先カード</span>
          <span class="store-rate">${escapeHtml(r.primary.rate)}</span>
        </div>
        <div class="store-how">${escapeHtml(r.primary.howToPay)}</div>
        <div class="store-reason">${escapeHtml(r.primary.reason)}</div>
      </div>

      <div class="store-runners">
        <div class="store-runner-row">
          <strong style="color:var(--ink);">次点：</strong>
          <span class="tag ${sMeta.code}" style="padding:1px 7px;font-size:11px;"><span class="dot"></span>${escapeHtml(sMeta.shortName)}</span>
          <span>${escapeHtml(r.secondary.rate)} — ${escapeHtml(r.secondary.note)}</span>
        </div>
        ${tMeta ? `
          <div class="store-runner-row">
            <strong style="color:var(--ink);">3位：</strong>
            <span class="tag ${tMeta.code}" style="padding:1px 7px;font-size:11px;"><span class="dot"></span>${escapeHtml(tMeta.shortName)}</span>
            <span>${escapeHtml(r.third.rate)} — ${escapeHtml(r.third.note)}</span>
          </div>
        ` : ''}
      </div>

      ${hist ? `
        <div class="store-foot num">
          <span>2026年実績：${hist.count}回</span>
          <span>年間 ${formatYen(hist.amount)}</span>
        </div>
      ` : ''}
    </article>
  `;
}

function renderOverviewSearch(query) {
  const results = searchStoreRules(query, {
    hiltonAchieved: metrics.hiltonAchieved,
    jcbAchieved: metrics.jcbAchieved,
  });
  const top = query.trim() ? results[0] : results.find((r) => r.id === 'gusto_bamiyan_jonathan') || results[0];
  $('ovSearchPreview').innerHTML = buildStoreCardHtml(top);
}

function renderCategoryChips() {
  const cats = [
    { id: 'ALL', label: 'すべて' },
    { id: 'コンビニ', label: 'コンビニ' },
    { id: '飲食', label: '飲食・ファミレス・カフェ' },
    { id: '小売', label: 'スーパー・ドラッグ・家電・百貨店' },
    { id: 'EC', label: 'EC・サブスク' },
    { id: '交通', label: '交通・旅行・車' },
    { id: '固定費', label: '固定費・公金・医療・チャージ' },
  ];
  const wrap = $('categoryFilterChips');
  wrap.innerHTML = cats.map((c) => `
    <button type="button" class="chip" data-cat="${c.id}" style="${activeCategory === c.id ? 'background:var(--ink);color:var(--bg);border-color:var(--ink);' : ''}">
      ${escapeHtml(c.label)}
    </button>
  `).join('');
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      renderCategoryChips();
      renderFullFinder($('fullSearchInput').value);
    });
  });
}

function matchCategoryGroup(rule, group) {
  if (group === 'ALL') return true;
  const c = rule.category;
  if (group === 'コンビニ') return c.includes('コンビニ');
  if (group === '飲食') return /ファミレス|牛丼|ファストフード|回転寿司|中華|飲食|カフェ|デリバリー/.test(c);
  if (group === '小売') return /ドラッグ|スーパー|家電|百貨店|日常/.test(c);
  if (group === 'EC') return /EC|フリマ|サブスク/.test(c);
  if (group === '交通') return /交通|旅行|車/.test(c);
  if (group === '固定費') return /公共|通信|税金|医療|プリペイド|電子マネー/.test(c);
  return true;
}

function renderFullFinder(query) {
  let list = query.trim()
    ? searchStoreRules(query, { hiltonAchieved: metrics.hiltonAchieved, jcbAchieved: metrics.jcbAchieved })
    : STORE_RULES.map((r) => searchStoreRules(r.name, { hiltonAchieved: metrics.hiltonAchieved, jcbAchieved: metrics.jcbAchieved })[0]);

  if (!query.trim()) {
    list = STORE_RULES.filter((r) => matchCategoryGroup(r, activeCategory)).map((r) => ({
      ...r,
      primary: { ...r.primary },
      secondary: { ...r.secondary },
      third: r.third ? { ...r.third } : null,
    }));
  }
  $('fullFinderGrid').innerHTML = list.map(buildStoreCardHtml).join('');
}

function renderKpiCards() {
  const statusMap = { achieved: '目標達成', on_track: '順調ペース', warning: '不足ペース' };

  $('kpiGrid').innerHTML = ['SMBC', 'AMEX', 'JCB'].map((code) => {
    const c = metrics.cardSummaries[code];
    const barColor = code === 'SMBC' ? 'var(--smbc-bar)' : code === 'JCB' ? 'var(--jcb-bar)' : 'var(--amex-bar)';

    let breakdownHtml = '';
    if (code === 'SMBC') {
      const eb = c.extraBreakdown;
      const riskLabel = eb.smbc7OnlyAnnual < 100000 ? '不足リスクあり' : '達成圏内';
      breakdownHtml = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>除外：SBIクレカ積立</span><strong>${formatYen(c.excludedTsumitate)}（対象外）</strong></div>
          <div class="breakdown-row"><span>除外：交通系ICチャージ</span><strong>${formatYen(c.excludedIcoca)}（対象外）</strong></div>
          ${eb.oldMainJanApr > 0 ? `<div class="breakdown-row"><span>参考：1〜4月旧メイン期</span><span>${formatYen(eb.oldMainJanApr)}</span></div>` : ''}
          ${eb.smbc7OnlyAnnual > 0 ? `<div class="breakdown-row"><span>来期試算（7%対象店のみ）</span><strong style="color:${eb.smbc7OnlyAnnual < 100000 ? 'var(--danger)' : 'var(--ok)'}">年約 ${formatYen(eb.smbc7OnlyAnnual)}（${riskLabel}）</strong></div>` : ''}
          ${eb.withSoftBankAnnual > 0 ? `<div class="breakdown-row"><span>来期試算（＋ソフトバンク携帯）</span><strong style="color:var(--ok)">年約 ${formatYen(eb.withSoftBankAnnual)}（安全圏）</strong></div>` : ''}
        </div>
      `;
    } else if (code === 'JCB') {
      const eb = c.extraBreakdown;
      breakdownHtml = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>うちワンバンク（集計対象確認済）</span><strong>${formatYen(eb.oneBankAmount || 0)}</strong></div>
          <div class="breakdown-row"><span>除外：交通系ICチャージ</span><strong>${formatYen(c.excludedIcoca)}（対象外）</strong></div>
          <div class="breakdown-row"><span>集計期間</span><span>${c.cycleStart} 〜 ${c.cycleEnd}</span></div>
        </div>
      `;
    } else if (code === 'AMEX') {
      const eb = c.extraBreakdown;
      breakdownHtml = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>うち0ptチャージ（ICOCA等）</span><strong>${formatYen(eb.zeroPtChargeAmount || 0)}（実績補完）</strong></div>
          <div class="breakdown-row"><span>うち半減対象（公共・税金・医療）</span><strong>${formatYen(eb.halfRateAmount || 0)}</strong></div>
          <div class="breakdown-row"><span>集計期間</span><span>${c.cycleStart} 〜 ${c.cycleEnd}</span></div>
        </div>
      `;
    }

    return `
      <article class="kpi-card">
        <div class="kpi-head">
          <div>
            <div class="kpi-name">
              <span class="tag ${code}" style="padding:2px 7px;"><span class="dot"></span>${escapeHtml(c.meta.badge)}</span>
              <span>${escapeHtml(c.shortName)}</span>
            </div>
            <div class="kpi-goal">${escapeHtml(c.targetLabel)}</div>
            <div class="kpi-goal num" style="color:var(--ink-secondary);font-weight:600;">集計期間：${escapeHtml(c.cycleStart)} 〜 ${escapeHtml(c.cycleEnd)}</div>
          </div>
          <span class="status-label ${c.statusBadge}">${statusMap[c.statusBadge]}</span>
        </div>

        <div class="kpi-figure num">
          <div class="kpi-val">${formatYenParts(c.currentAmount)}</div>
          <div class="kpi-of">/ ${formatYen(c.target)} (${c.pct}%)</div>
        </div>

        <div class="bar-track" role="progressbar" aria-valuenow="${c.pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="bar-fill" style="width:${c.pct}%;background:${barColor};"></div>
        </div>

        <div class="kpi-metrics num">
          <div>
            <div class="metric-lbl">目標まで残り</div>
            <div class="metric-val" style="color:${c.remaining === 0 ? 'var(--ok)' : 'var(--ink)'}">
              ${c.remaining === 0 ? '達成済み' : formatYen(c.remaining)}
            </div>
          </div>
          <div>
            <div class="metric-lbl">締日まで</div>
            <div class="metric-val">${c.daysLeft}日 <span style="font-size:11px;font-weight:500;color:var(--ink-muted);">(${c.cycleEnd.slice(5)})</span></div>
          </div>
          <div>
            <div class="metric-lbl">着地予測</div>
            <div class="metric-val" style="color:${c.projectedTotal >= c.target ? 'var(--ok)' : 'var(--danger)'}">${formatYen(c.projectedTotal)}</div>
          </div>
          <div>
            <div class="metric-lbl">必要月ペース</div>
            <div class="metric-val">${c.remaining === 0 ? '¥0 / 月' : `${formatYen(c.neededPerMonth)} / 月`}</div>
          </div>
        </div>

        ${breakdownHtml}
        <div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(c.forecastBasis)}</div>
      </article>
    `;
  }).join('');
}

function renderMonthlyChart() {
  const w = 640;
  const h = 230;
  const padL = 48;
  const padB = 30;
  const padT = 14;
  const plotW = w - padL - 12;
  const plotH = h - padB - padT;

  if (chartScope !== 'ALL') {
    const c = metrics.cardSummaries[chartScope];
    const sm = c.slidingMonths;
    const barColor = chartScope === 'SMBC' ? 'var(--smbc-bar)' : chartScope === 'JCB' ? 'var(--jcb-bar)' : 'var(--amex-bar)';
    $('chartHeading').textContent = `${c.shortName} 集計期間スライド推移`;
    $('chartSummarySub').textContent = `期間 ${c.cycleStart} 〜 ${c.cycleEnd}（対象累計 ${formatYen(c.currentAmount)} / 目標 ${formatYen(c.target)}）`;

    const maxVal = Math.max(...sm.map((s) => s.amount), 30000);
    const step = plotW / sm.length;
    const barW = Math.min(28, Math.max(12, Math.floor(step) - 10));

    const grid = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const y = padT + plotH * (1 - r);
      const man = Math.round((maxVal * r) / 10000);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="var(--chart-grid)" stroke-width="1"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--chart-axis)" font-size="11">${man}万</text>
      `;
    }).join('');

    const bars = sm.map((s, i) => {
      const x = padL + i * step + (step - barW) / 2;
      const bh = (s.amount / maxVal) * plotH;
      const y = padT + plotH - bh;
      const label = i === 0 || s.ym.endsWith('-01') ? `${s.ym.slice(2, 4)}/${Number(s.ym.slice(5))}` : `${Number(s.ym.slice(5))}月`;
      return `
        <g class="bar-g" data-single="1" data-ym="${escapeHtml(s.ym)}" data-amt="${s.amount}" data-fut="${s.isFuture ? '1' : '0'}" style="cursor:pointer;">
          <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(s.isFuture ? 2 : 0, bh)}" fill="${s.isFuture ? 'var(--chart-grid)' : barColor}" rx="2"/>
          <text x="${x + barW / 2}" y="${h - 8}" text-anchor="middle" fill="var(--chart-axis)" font-size="10.5">${escapeHtml(label)}</text>
        </g>
      `;
    }).join('');

    $('monthlyChart').innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">${grid}${bars}</svg>`;
    $('monthlyChart').querySelectorAll('.bar-g').forEach((g) => {
      g.addEventListener('mouseenter', () => {
        const fut = g.dataset.fut === '1' ? '（これからの月）' : '';
        $('chartTooltip').textContent = `${g.dataset.ym}（${c.shortName}対象利用）：${formatYen(Number(g.dataset.amt))}${fut}`;
      });
    });
    return;
  }

  $('chartHeading').textContent = '月別カード利用推移（全カード・SBI積立除く）';
  const series = metrics.monthlySeries;
  $('chartSummarySub').textContent = `実決済合計 ${formatYen(metrics.totalRealSpend)}（別途SBI積立 ${formatYen(metrics.totalTsumitate)} は除外）`;

  if (series.length === 0) {
    $('monthlyChart').innerHTML = '<div style="padding:32px;text-align:center;color:var(--ink-muted);font-size:13px;">表示する月別データがありません。</div>';
    return;
  }

  const maxVal = Math.max(...series.map((s) => s.total), 100000);
  const step = plotW / series.length;
  const barW = Math.min(28, Math.max(10, Math.floor(step) - 10));

  const grid = [0, 0.25, 0.5, 0.75, 1].map((r) => {
    const y = padT + plotH * (1 - r);
    const man = Math.round((maxVal * r) / 10000);
    return `
      <line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="var(--chart-grid)" stroke-width="1"/>
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--chart-axis)" font-size="11">${man}万</text>
    `;
  }).join('');

  const bars = series.map((s, i) => {
    const x = padL + i * step + (step - barW) / 2;
    const hS = (s.SMBC / maxVal) * plotH;
    const hJ = (s.JCB / maxVal) * plotH;
    const hA = (s.AMEX / maxVal) * plotH;
    const yS = padT + plotH - hS;
    const yJ = yS - hJ;
    const yA = yJ - hA;
    return `
      <g class="bar-g" data-ym="${escapeHtml(s.ym)}" data-smbc="${s.SMBC}" data-jcb="${s.JCB}" data-amex="${s.AMEX}" data-total="${s.total}" style="cursor:pointer;">
        <rect x="${x}" y="${yS}" width="${barW}" height="${Math.max(0, hS)}" fill="var(--smbc-bar)" rx="1.5"/>
        <rect x="${x}" y="${yJ}" width="${barW}" height="${Math.max(0, hJ)}" fill="var(--jcb-bar)" rx="1.5"/>
        <rect x="${x}" y="${yA}" width="${barW}" height="${Math.max(0, hA)}" fill="var(--amex-bar)" rx="2"/>
        <text x="${x + barW / 2}" y="${h - 8}" text-anchor="middle" fill="var(--chart-axis)" font-size="11">${escapeHtml(s.ym.slice(5))}月</text>
      </g>
    `;
  }).join('');

  $('monthlyChart').innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">${grid}${bars}</svg>`;

  $('monthlyChart').querySelectorAll('.bar-g').forEach((g) => {
    g.addEventListener('mouseenter', () => {
      $('chartTooltip').textContent = `${g.dataset.ym}：合計 ${formatYen(Number(g.dataset.total))}（三井住友 ${formatYen(Number(g.dataset.smbc))} / JCB ${formatYen(Number(g.dataset.jcb))} / ヒルトン ${formatYen(Number(g.dataset.amex))}）`;
    });
  });
}

function buildGroupedAlertHtml(g) {
  const detailsHtml = g.count > 1 ? `
    <details class="alert-details">
      <summary>明細内訳（${g.count}件）を表示</summary>
      <div class="alert-sub-list num">
        ${g.items.map((it) => `
          <div class="alert-sub-item">
            <span>${escapeHtml(it.date)}（${escapeHtml(it.merchant)}）</span>
            <span>${formatYen(it.amount)}</span>
          </div>
        `).join('')}
      </div>
    </details>
  ` : '';

  return `
    <div class="alert-row">
      <div class="alert-row-head">
        <span>${escapeHtml(g.issue.title)}<span class="count-chip num">${g.count}回</span></span>
        <span class="loss-chip num">機会損失 約${formatYen(g.totalLoss)}</span>
      </div>
      <div class="alert-meta num">
        <span>最終 ${escapeHtml(g.latestDate)}</span>
        <span>合計利用額 ${formatYen(g.totalAmount)}</span>
        <span>推奨：${escapeHtml(g.issue.expectedLabel || CARD_META[g.issue.expectedCard].shortName)}</span>
      </div>
      <div class="alert-advice">${escapeHtml(g.issue.advice)}</div>
      ${detailsHtml}
    </div>
  `;
}

function renderAlerts() {
  // Overview preview (top 5 grouped)
  const groupedAll = groupAlerts(metrics.alerts);
  $('ovAlertSub').textContent = `${groupedAll.length}パターン（計${metrics.alerts.length}件） / 概算損失 ${formatYen(metrics.totalOpportunityLoss)}`;
  $('ovAlertList').innerHTML = groupedAll.length
    ? groupedAll.slice(0, 5).map(buildGroupedAlertHtml).join('')
    : '<div style="padding:20px;text-align:center;color:var(--ok);font-size:13px;">見直し対象の決済はありません。</div>';

  // Full alerts tab (grouped!)
  const f = $('alertFilterSelect').value;
  let filtered = metrics.alerts;
  if (f === 'high') filtered = filtered.filter((a) => a.issue.severity === 'high');
  if (f === 'recent') filtered = filtered.filter((a) => a.date >= metrics.recent60Cutoff);
  const grouped = groupAlerts(filtered);
  const sumLoss = filtered.reduce((s, a) => s + a.issue.lossYen, 0);
  $('fullAlertSub').textContent = `${grouped.length}パターン（計${filtered.length}件） / 概算機会損失合計 ${formatYen(sumLoss)}`;
  $('fullAlertList').innerHTML = grouped.length
    ? grouped.map(buildGroupedAlertHtml).join('')
    : '<div style="padding:24px;text-align:center;color:var(--ok);font-size:13px;">該当する見直し対象はありません。</div>';
}

function populateMonthFilter() {
  const sel = $('txMonthFilter');
  const cur = sel.value;
  const months = [...new Set(appData.transactions.map((t) => t.date.slice(0, 7)))].sort().reverse();
  sel.innerHTML = '<option value="ALL">すべての月</option>' + months.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  if (months.includes(cur)) sel.value = cur;
}

function renderTxTable() {
  const q = $('txSearch').value.trim().toLowerCase();
  const card = $('txCardFilter').value;
  const ym = $('txMonthFilter').value;
  const onlyAlerts = $('txOnlyAlerts').checked;

  const filtered = appData.transactions.filter((t) => {
    if (card !== 'ALL' && t.cardCode !== card) return false;
    if (ym !== 'ALL' && !t.date.startsWith(ym)) return false;
    if (q && !(`${t.merchant} ${t.category} ${t.rawMerchant}`).toLowerCase().includes(q)) return false;
    if (onlyAlerts && !auditTransaction(t)) return false;
    return true;
  });

  $('txTableCount').textContent = `${filtered.length}件表示（全${appData.transactions.length}件）`;

  $('txTableBody').innerHTML = filtered.slice(0, 200).map((t) => {
    const issue = auditTransaction(t);
    const meta = CARD_META[t.cardCode] || { badge: t.cardCode, code: '' };
    let statusHtml = '<span style="font-size:12px;color:var(--ok);">適正</span>';
    if (issue) {
      statusHtml = `<span class="loss-chip" title="${escapeHtml(issue.advice)}">${escapeHtml(issue.tag)}</span>`;
    } else if (t.isTsumitate) {
      statusHtml = '<span style="font-size:12px;color:var(--ink-muted);">SBI積立（対象外）</span>';
    }
    return `
      <tr>
        <td class="num" style="white-space:nowrap;">${escapeHtml(t.date)}</td>
        <td><span class="tag ${escapeHtml(meta.code)}"><span class="dot"></span>${escapeHtml(meta.badge)}</span></td>
        <td style="font-weight:500;">${escapeHtml(t.merchant)}</td>
        <td style="color:var(--ink-muted);font-size:12px;">${escapeHtml(t.category)}</td>
        <td class="amt num">${formatYen(t.amount)}</td>
        <td>${statusHtml}</td>
      </tr>
    `;
  }).join('');
}

async function handleCsvFiles(files) {
  if (!files || files.length === 0) return;

  // Try local Python server endpoint first
  const fd = new FormData();
  for (const f of files) fd.append('files', f);
  try {
    const res = await fetch('/api/upload-csv', { method: 'POST', body: fd });
    if (res.ok) {
      const json = await res.json();
      showToast(`${json.added}件の明細を取り込みました`);
      appData = await loadAppData();
      renderAll();
      $('uploadDialog').close();
      return;
    }
  } catch {
    // Client-side fallback (works on GitHub Pages offline/cloud!)
  }

  let added = 0;
  const extra = loadExtraTransactions();
  for (const f of files) {
    const buf = await f.arrayBuffer();
    let text = new TextDecoder('shift_jis').decode(buf);
    if (!/[あ-んア-ン一-龥]/.test(text)) text = new TextDecoder('utf-8').decode(buf);

    for (const line of text.split(/\r?\n/)) {
      const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
      if (cols.length >= 4 && /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(cols[0])) {
        const amt = Number((cols[5] || cols[3] || cols[2] || '').replace(/,/g, ''));
        if (!Number.isNaN(amt) && amt !== 0) {
          const dt = cols[0].split('/').map((p, i) => (i === 0 ? p : p.padStart(2, '0'))).join('-');
          const lower = f.name.toLowerCase();
          const cardCode = lower.includes('amex') || lower.includes('activity') ? 'AMEX' : lower.includes('jcb') || lower.includes('meisai') ? 'JCB' : 'SMBC';
          const rawM = cols[1] || cols[2];
          if (/前回分口座振替|基本カード年会費/.test(rawM)) continue;
          extra.push({
            id: `local_${Date.now()}_${added}`,
            date: dt,
            cardCode,
            cardName: CARD_META[cardCode].name,
            merchant: rawM,
            rawMerchant: rawM,
            category: /ＳＢＩ証券|SBI証券/.test(rawM) ? '投資・クレカ積立' : 'CSV取込',
            amount: amt,
            paymentMethod: 'CSV取込',
            pointFlag: '',
            isTsumitate: /ＳＢＩ証券|SBI証券/.test(rawM),
            isAmbiguous: false,
            status: 'confirmed',
          });
          added++;
        }
      }
    }
  }
  saveExtraTransactions(extra);
  showToast(`端末内に${added}件を取り込みました`);
  appData = await loadAppData();
  renderAll();
  $('uploadDialog').close();
}

function bindEvents() {
  const titles = {
    overview: '概要・年間進捗',
    finder: '店舗別カード検索',
    alerts: '見直し対象決済',
    transactions: '統合明細一覧',
    automation: '自動同期・設定',
  };
  document.querySelectorAll('.side-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.section, titles[btn.dataset.section]));
  });
  $('gotoAlertsBtn').addEventListener('click', () => switchSection('alerts', titles.alerts));
  $('bannerOpenSync').addEventListener('click', () => switchSection('automation', titles.automation));

  $('modeCurrentBtn').addEventListener('click', () => {
    viewMode = 'current';
    $('modeCurrentBtn').classList.add('active');
    $('mode2026Btn').classList.remove('active');
    renderAll();
  });
  $('mode2026Btn').addEventListener('click', () => {
    viewMode = 'year2026';
    $('mode2026Btn').classList.add('active');
    $('modeCurrentBtn').classList.remove('active');
    renderAll();
  });

  // Overview search
  const ovIn = $('ovSearchInput');
  const ovCl = $('ovSearchClear');
  ovIn.addEventListener('input', () => {
    ovCl.classList.toggle('visible', ovIn.value.length > 0);
    renderOverviewSearch(ovIn.value);
  });
  ovCl.addEventListener('click', () => {
    ovIn.value = '';
    ovCl.classList.remove('visible');
    renderOverviewSearch('');
    ovIn.focus();
  });

  // Full finder search
  const fIn = $('fullSearchInput');
  const fCl = $('fullSearchClear');
  fIn.addEventListener('input', () => {
    fCl.classList.toggle('visible', fIn.value.length > 0);
    renderFullFinder(fIn.value);
  });
  fCl.addEventListener('click', () => {
    fIn.value = '';
    fCl.classList.remove('visible');
    renderFullFinder('');
    fIn.focus();
  });

  $('alertFilterSelect').addEventListener('change', renderAlerts);
  ['txSearch', 'txCardFilter', 'txMonthFilter', 'txOnlyAlerts'].forEach((id) => {
    $(id).addEventListener('input', renderTxTable);
    $(id).addEventListener('change', renderTxTable);
  });

  // Upload dialog
  const dlg = $('uploadDialog');
  $('openUploadBtn').addEventListener('click', () => dlg.showModal());
  $('closeUploadDialog').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const dz = $('csvDropzone');
  const fi = $('csvFileInput');
  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('dragover'); handleCsvFiles(e.dataTransfer.files); });
  fi.addEventListener('change', () => handleCsvFiles(fi.files));

  $('chartScopeTabs').querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      chartScope = btn.dataset.scope;
      $('chartScopeTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderMonthlyChart();
    });
  });

  // Cycle customization inputs
  const syncCycleInputs = () => {
    const cs = metrics.cardSummaries;
    $('cySmbcM').value = cs.SMBC.startMonth;
    $('cySmbcD').value = cs.SMBC.startDay;
    $('cyAmexM').value = cs.AMEX.startMonth;
    $('cyAmexD').value = cs.AMEX.startDay;
    $('cyJcbM').value = cs.JCB.startMonth;
    $('cyJcbD').value = cs.JCB.startDay;
  };
  setTimeout(syncCycleInputs, 0);

  $('saveCyclesBtn').addEventListener('click', async () => {
    saveSettings({
      customCycles: {
        SMBC: { startMonth: Number($('cySmbcM').value) || 5, startDay: Number($('cySmbcD').value) || 1 },
        AMEX: { startMonth: Number($('cyAmexM').value) || 5, startDay: Number($('cyAmexD').value) || 5 },
        JCB: { startMonth: Number($('cyJcbM').value) || 12, startDay: Number($('cyJcbD').value) || 16 },
      },
    });
    appData = await loadAppData();
    renderAll();
    showToast('各カードの集計期間を保存しました');
  });

  // GAS settings
  $('gasUrlInput').value = appData.settings.gasApiUrl || '';
  $('gasTokenInput').value = appData.settings.gasApiToken || '';
  $('saveGasBtn').addEventListener('click', async () => {
    saveSettings({ gasApiUrl: $('gasUrlInput').value.trim(), gasApiToken: $('gasTokenInput').value.trim() });
    appData = await loadAppData();
    renderAll();
    showToast('同期設定を保存しました');
  });
  $('clearLocalDataBtn').addEventListener('click', async () => {
    saveExtraTransactions([]);
    appData = await loadAppData();
    renderAll();
    showToast('端末内の取込データを初期化しました');
  });
}

async function boot() {
  initIconsAndTheme();
  appData = await loadAppData();
  bindEvents();
  renderAll();
}

boot();
