import { icon } from './icons.js';
import { CARD_META, searchStoreRules } from './rules.js';
import { loadAppData, computeDashboardMetrics, formatYen, formatYenParts, groupAlerts, saveSettings, saveExtraTransactions, loadExtraTransactions } from './data.js';

let appData = null;
let metrics = null;
let viewMode = 'current';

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
  setTimeout(() => el.classList.remove('show'), 2600);
}

function syncTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const meta = $('metaThemeColor');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0d1117' : '#f6f7f9');
  $('mThemeBtn').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 18);
}

function initIconsAndTheme() {
  $('mBrandIcon').innerHTML = icon('card', 15);
  $('mPcBtn').innerHTML = `${icon('monitor', 16)}<span>PC</span>`;
  $('mSearchIco').innerHTML = icon('search', 16);
  $('mSearchClear').innerHTML = icon('x', 14);
  document.querySelectorAll('.m-nav-item').forEach((btn) => {
    btn.querySelector('.m-nav-ico').innerHTML = icon(btn.dataset.ico, 19);
  });

  const saved = localStorage.getItem('cardpilot_theme_v2') || 'light';
  syncTheme(saved);
  $('mThemeBtn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('cardpilot_theme_v2', next);
    syncTheme(next);
  });
}

function renderAll() {
  metrics = computeDashboardMetrics(appData, viewMode);
  const mainMeta = CARD_META[metrics.recommendedMainCard];
  $('mMainHint').textContent = `メイン推奨：${mainMeta.shortName}`;
  $('mSyncStatus').textContent = appData.gasStatus.message;
  $('mDemoNotice').style.display = appData.gasStatus.isDemo ? 'flex' : 'none';

  const hasHigh = metrics.alerts.some((a) => a.issue.severity === 'high');
  $('mNavDot').style.display = hasHigh ? 'block' : 'none';

  renderQuickChips();
  renderSearch($('mSearchInput').value);
  renderProgress();
  renderAlerts();
}

function renderQuickChips() {
  const chips = ['ガスト', 'セブン', 'ローソン', 'ファミマ', 'サイゼ', 'ドトール', 'スタバ', 'マック', '改札', 'コストコ', 'ウエルシア', 'Amazon', '食事'];
  const wrap = $('mQuickChips');
  wrap.innerHTML = chips.map((c) => `<button type="button" class="chip" data-q="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('mSearchInput').value = btn.dataset.q;
      $('mSearchClear').classList.add('visible');
      renderSearch(btn.dataset.q);
    });
  });
}

function renderSearch(query) {
  const results = searchStoreRules(query, {
    hiltonAchieved: metrics.hiltonAchieved,
    jcbAchieved: metrics.jcbAchieved,
  });
  const wrap = $('mSearchResults');

  if (!query.trim()) {
    wrap.innerHTML = results.slice(0, 7).map((r) => {
      const pMeta = CARD_META[r.primary.card];
      const sMeta = CARD_META[r.secondary.card];
      return `
        <article class="store-item" style="padding:14px;">
          <div class="store-item-head">
            <div>
              <div class="store-item-name">${escapeHtml(r.name)}</div>
              <div class="store-item-cat">${escapeHtml(r.primary.rate)}</div>
            </div>
            <span class="tag ${pMeta.code}"><span class="dot"></span>${escapeHtml(pMeta.badge)}</span>
          </div>
          <div class="store-how" style="font-size:12.5px;">${escapeHtml(r.primary.howToPay)}</div>
          <div style="font-size:11.5px;color:var(--ink-muted);">次点：${escapeHtml(sMeta.shortName)}（${escapeHtml(r.secondary.rate)}）</div>
        </article>
      `;
    }).join('');
    return;
  }

  const top = results[0];
  const pMeta = CARD_META[top.primary.card];
  const sMeta = CARD_META[top.secondary.card];
  const tMeta = top.third ? CARD_META[top.third.card] : null;
  const dotColor = pMeta.code === 'SMBC' ? 'var(--smbc-bar)' : pMeta.code === 'JCB' ? 'var(--jcb-bar)' : pMeta.code === 'AMEX' ? 'var(--amex-bar)' : 'var(--amazon-bar)';

  let html = `
    ${top.isFallback ? `<div style="font-size:12px;color:var(--amex);font-weight:600;padding:0 2px;">「${escapeHtml(top.fallbackQuery)}」は特約対象外のため標準ルールを表示</div>` : ''}
    ${top.switchedNotice ? `<div style="font-size:12px;color:var(--ok);font-weight:600;padding:0 2px;">${escapeHtml(top.switchedNotice)}</div>` : ''}
    <article class="m-result-top">
      <div class="m-result-rank">
        <span style="font-size:12px;color:var(--ink-muted);font-weight:600;">${escapeHtml(top.name)}</span>
        <span class="tag ${pMeta.code}"><span class="dot"></span>1位 おすすめ</span>
      </div>
      <div class="m-result-card-title">
        <span class="m-result-dot" style="background:${dotColor};"></span>
        <span>${escapeHtml(pMeta.name)}</span>
      </div>
      <div class="m-result-rate">${escapeHtml(top.primary.rate)}</div>
      <div class="m-how-box">${escapeHtml(top.primary.howToPay)}</div>
      <div style="font-size:12px;color:var(--ink-muted);">${escapeHtml(top.primary.reason)}</div>
    </article>

    <div class="card" style="padding:14px;display:flex;flex-direction:column;gap:8px;">
      <div class="store-runner-row">
        <strong style="font-size:12.5px;">次点：</strong>
        <span class="tag ${sMeta.code}"><span class="dot"></span>${escapeHtml(sMeta.shortName)}</span>
        <span style="font-size:12.5px;">${escapeHtml(top.secondary.rate)}</span>
      </div>
      <div style="font-size:12px;color:var(--ink-muted);">${escapeHtml(top.secondary.note)}</div>
      ${tMeta ? `
        <div class="store-runner-row" style="padding-top:6px;border-top:1px solid var(--border);">
          <strong style="font-size:12.5px;">3位：</strong>
          <span class="tag ${tMeta.code}"><span class="dot"></span>${escapeHtml(tMeta.shortName)}</span>
          <span style="font-size:12px;">${escapeHtml(top.third.rate)}</span>
        </div>
      ` : ''}
    </div>
  `;

  if (results.length > 1) {
    html += `<div style="font-size:11.5px;color:var(--ink-muted);font-weight:600;padding:2px;">関連する候補</div>`;
    html += results.slice(1, 5).map((r) => {
      const m = CARD_META[r.primary.card];
      return `
        <div class="card" style="padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-size:13.5px;font-weight:600;">${escapeHtml(r.name)}</div>
            <div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(r.primary.rate)}</div>
          </div>
          <span class="tag ${m.code}"><span class="dot"></span>${escapeHtml(m.badge)}</span>
        </div>
      `;
    }).join('');
  }
  wrap.innerHTML = html;
}

function renderProgress() {
  const mainMeta = CARD_META[metrics.recommendedMainCard];
  $('mMainCardBanner').innerHTML = `
    <div class="card" style="padding:14px 16px;">
      <div style="font-size:11.5px;color:var(--ink-muted);font-weight:600;">現在のApple Payメイン推奨</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
        <span class="tag ${mainMeta.code}"><span class="dot"></span>${escapeHtml(mainMeta.badge)}</span>
        <strong style="font-size:15px;">${escapeHtml(mainMeta.name)}</strong>
      </div>
      <div class="num" style="font-size:12px;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(metrics.recommendedMainReason)}</div>
    </div>
  `;

  const statusMap = { achieved: '達成', on_track: '順調', warning: '不足ペース' };
  $('mKpiList').innerHTML = ['SMBC', 'AMEX', 'JCB'].map((code) => {
    const c = metrics.cardSummaries[code];
    const barColor = code === 'SMBC' ? 'var(--smbc-bar)' : code === 'JCB' ? 'var(--jcb-bar)' : 'var(--amex-bar)';
    let extraNote = '';
    if (code === 'SMBC') {
      const eb = c.extraBreakdown;
      extraNote = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>除外：SBI積立</span><strong>${formatYen(c.excludedTsumitate)}（対象外）</strong></div>
          <div class="breakdown-row"><span>除外：ICOCA</span><strong>${formatYen(c.excludedIcoca)}（対象外）</strong></div>
          ${eb.smbc7OnlyAnnual > 0 ? `<div class="breakdown-row"><span>7%店舗のみ年試算</span><strong style="color:${eb.smbc7OnlyAnnual < 100000 ? 'var(--danger)' : 'var(--ok)'}">約${formatYen(eb.smbc7OnlyAnnual)}</strong></div>` : ''}
          ${eb.withSoftBankAnnual > 0 ? `<div class="breakdown-row"><span>＋ソフトバンク携帯</span><strong style="color:var(--ok)">約${formatYen(eb.withSoftBankAnnual)}</strong></div>` : ''}
        </div>
      `;
    } else if (code === 'JCB') {
      extraNote = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>ワンバンク（集計対象済）</span><strong>${formatYen(c.extraBreakdown.oneBankAmount || 0)}</strong></div>
          <div class="breakdown-row"><span>除外：ICOCA</span><strong>${formatYen(c.excludedIcoca)}</strong></div>
        </div>
      `;
    } else if (code === 'AMEX') {
      extraNote = `
        <div class="breakdown-box num">
          <div class="breakdown-row"><span>うち0ptチャージ</span><strong>${formatYen(c.extraBreakdown.zeroPtChargeAmount || 0)}</strong></div>
          <div class="breakdown-row"><span>うち半減対象</span><strong>${formatYen(c.extraBreakdown.halfRateAmount || 0)}</strong></div>
        </div>
      `;
    }

    return `
      <article class="kpi-card" style="padding:15px;">
        <div class="kpi-head">
          <div>
            <div class="kpi-name">
              <span class="tag ${code}" style="padding:2px 7px;"><span class="dot"></span>${escapeHtml(c.meta.badge)}</span>
              <span>${escapeHtml(c.shortName)}</span>
            </div>
            <div class="kpi-goal">${escapeHtml(c.targetLabel)}</div>
            <div class="kpi-goal num" style="color:var(--ink-secondary);font-weight:600;">期間：${escapeHtml(c.cycleStart)} 〜 ${escapeHtml(c.cycleEnd)}</div>
          </div>
          <span class="status-label ${c.statusBadge}">${statusMap[c.statusBadge]}</span>
        </div>
        <div class="kpi-figure num">
          <div class="kpi-val" style="font-size:22px;">${formatYenParts(c.currentAmount)}</div>
          <div class="kpi-of">/ ${formatYen(c.target)} (${c.pct}%)</div>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${c.pct}%;background:${barColor};"></div></div>
        <div class="kpi-metrics num">
          <div><div class="metric-lbl">残り金額</div><div class="metric-val">${c.remaining === 0 ? '達成済' : formatYen(c.remaining)}</div></div>
          <div><div class="metric-lbl">締日まで</div><div class="metric-val">${c.daysLeft}日 (${escapeHtml(c.cycleEnd.slice(5))})</div></div>
          <div><div class="metric-lbl">着地予測</div><div class="metric-val" style="color:${c.projectedTotal >= c.target ? 'var(--ok)' : 'var(--danger)'}">${formatYen(c.projectedTotal)}</div></div>
          <div><div class="metric-lbl">必要月ペース</div><div class="metric-val">${c.remaining === 0 ? '¥0' : `${formatYen(c.neededPerMonth)}/月`}</div></div>
        </div>
        ${extraNote}
      </article>
    `;
  }).join('');
}

function renderAlerts() {
  const f = $('mAlertFilter').value;
  let list = metrics.alerts;
  if (f === 'high') list = list.filter((a) => a.issue.severity === 'high');
  if (f === 'recent') list = list.filter((a) => a.date >= metrics.recent60Cutoff);

  const grouped = groupAlerts(list);
  const loss = list.reduce((s, a) => s + a.issue.lossYen, 0);
  $('mAlertSummary').textContent = `${grouped.length}パターン（計${list.length}件） / 機会損失目安 ${formatYen(loss)}`;

  $('mAlertList').innerHTML = grouped.length === 0
    ? '<div class="card" style="text-align:center;color:var(--ok);font-size:13px;">該当する見直し対象はありません。</div>'
    : grouped.map((g) => `
      <div class="alert-row">
        <div class="alert-row-head">
          <span>${escapeHtml(g.issue.title)}<span class="count-chip num">${g.count}回</span></span>
          <span class="loss-chip num">約${formatYen(g.totalLoss)}</span>
        </div>
        <div class="alert-meta num">
          <span>最終 ${escapeHtml(g.latestDate)}</span>
          <span>合計 ${formatYen(g.totalAmount)}</span>
          <span>推奨：${escapeHtml(g.issue.expectedLabel || CARD_META[g.issue.expectedCard].shortName)}</span>
        </div>
        <div class="alert-advice">${escapeHtml(g.issue.advice)}</div>
        ${g.count > 1 ? `
          <details class="alert-details">
            <summary>内訳（${g.count}件）を表示</summary>
            <div class="alert-sub-list num">
              ${g.items.map((it) => `
                <div class="alert-sub-item">
                  <span>${escapeHtml(it.date)}</span>
                  <span>${formatYen(it.amount)}</span>
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}
      </div>
    `).join('');
}

async function handleMobileCsv(files) {
  if (!files || files.length === 0) return;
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
            id: `m_${Date.now()}_${added}`,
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
  appData = await loadAppData();
  renderAll();
  showToast(`端末内に${added}件を取り込みました`);
}

function bindEvents() {
  const dock = $('mThumbDock');
  const main = $('mMain');
  document.querySelectorAll('.m-nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tab;
      document.querySelectorAll('.m-nav-item').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.m-tab').forEach((p) => p.classList.toggle('active', p.id === `tab-${t}`));
      dock.style.display = t === 'search' ? 'block' : 'none';
      main.classList.toggle('m-tab-search-active', t === 'search');
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  const sIn = $('mSearchInput');
  const sCl = $('mSearchClear');
  sIn.addEventListener('input', () => {
    sCl.classList.toggle('visible', sIn.value.length > 0);
    renderSearch(sIn.value);
  });
  sCl.addEventListener('click', () => {
    sIn.value = '';
    sCl.classList.remove('visible');
    renderSearch('');
    sIn.focus();
  });

  $('mModeCurrent').addEventListener('click', () => {
    viewMode = 'current';
    $('mModeCurrent').classList.add('active');
    $('mMode2026').classList.remove('active');
    renderAll();
  });
  $('mMode2026').addEventListener('click', () => {
    viewMode = 'year2026';
    $('mMode2026').classList.add('active');
    $('mModeCurrent').classList.remove('active');
    renderAll();
  });

  $('mAlertFilter').addEventListener('change', renderAlerts);

  $('mGasUrl').value = appData.settings.gasApiUrl || '';
  $('mGasToken').value = appData.settings.gasApiToken || '';
  $('mSaveGasBtn').addEventListener('click', async () => {
    saveSettings({ gasApiUrl: $('mGasUrl').value.trim(), gasApiToken: $('mGasToken').value.trim() });
    appData = await loadAppData();
    renderAll();
    showToast('同期設定を保存しました');
  });

  $('mCsvBtn').addEventListener('click', () => $('mCsvInput').click());
  $('mCsvInput').addEventListener('change', () => handleMobileCsv($('mCsvInput').files));
}

async function boot() {
  initIconsAndTheme();
  appData = await loadAppData();
  bindEvents();
  renderAll();
}

boot();
