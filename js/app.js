/**
 * Main application controller for DonDive ECMWF (EN / 简体中文).
 */

import { getAllSites, saveCustomSite, deleteCustomSite } from './sites.js';
import { fetchSiteDataset } from './ecmwf.js';
import {
  DEFAULT_TUNING,
  loadTuning,
  saveTuning,
  scoreDataset,
  bearingToCompass,
  windShelterLabel,
} from './scoring.js';
import { TimelineChart, renderCompassSvg, formatShortDate, formatDayLabel } from './charts.js';
import { loadBeaconHillWebcams, refreshToraWebcam } from './webcams.js';
import {
  getInitialLang,
  saveLang,
  STRINGS,
  getSiteDisplay,
  compassLabel,
  verdictInfo,
  plainCalmLabelZh,
  plainVisLabelZh,
  plainWindStrengthZh,
  plainShelterZh,
  plainWaveFeelZh,
  plainCurrentFeelZh,
  buildChineseSummary,
  buildChineseBullets,
} from './i18n.js';

const $ = id => document.getElementById(id);

const state = {
  lang: getInitialLang(),
  showTechnicalInZh: false,
  sites: getAllSites(),
  activeSiteId: 'pencarrow',
  rawDataset: null,
  scoredDataset: null,
  selectedIdx: 0,
  chartMode: 'scores',
  tuning: loadTuning(),
};

const chart = new TimelineChart($('timeline-canvas'), {
  onSelectIndex(idx) {
    if (!state.scoredDataset) return;
    const h = state.scoredDataset.scoredHours[idx];
    if (!h) return;
    state.selectedIdx = idx;
    chart.setSelectedIndex(idx);
    renderHero();
    renderPlainChecklist();
    renderInspector();
    highlightActiveDayCard();
  },
});

const LEGENDS = {
  en: {
    scores: [
      { color: '#2dd4bf', label: 'Overall Dive Score (bottleneck-aware)' },
      { color: '#38bdf8', label: 'Calmness / Anti-Chop (dashed)' },
      { color: '#f59e0b', label: 'Visibility / Lagged Clarity (dotted)' },
    ],
    waves: [
      { color: '#38bdf8', label: 'ECMWF WAM 9 km Total Wave (m)' },
      { color: '#2dd4bf', label: 'MFWAM Primary Swell (m)' },
      { color: '#fb923c', label: 'MFWAM Short-Period Wind-Wave Chop (m, dashed)' },
    ],
    wind: [
      { color: '#f59e0b', label: 'ECMWF IFS 9 km Wind 10m (kt)' },
      { color: 'rgba(251, 146, 60, 0.7)', label: 'Wind Gusts (kt, dashed)' },
      { color: '#34d399', label: 'Mercator Ocean Current (×10 scale: 10 = 1.0 kt)' },
      { color: '#f87171', label: 'Current Opposing Waves (steepening)' },
    ],
    rain: [
      { color: '#38bdf8', label: 'GWRC Live Rain Gauges (past 14d, bars)' },
      { color: 'rgba(125, 211, 252, 0.5)', label: 'ECMWF IFS 9 km Rain Forecast (bars)' },
      { color: '#f59e0b', label: 'Decayed Runoff Load (mm)' },
      { color: '#34d399', label: 'GWRC River Flow (m³/s, normalized)' },
    ],
  },
  zh: {
    scores: [
      { color: '#2dd4bf', label: '综合推荐分（越高越适合下水）' },
      { color: '#38bdf8', label: '海面平稳度（虚线）' },
      { color: '#f59e0b', label: '海水清澈度（点线）' },
    ],
    waves: [
      { color: '#38bdf8', label: '总海浪高度（米）' },
      { color: '#2dd4bf', label: '外海涌浪（米）' },
      { color: '#fb923c', label: '风吹碎浪（米，虚线）' },
    ],
    wind: [
      { color: '#f59e0b', label: '平均风速（节）' },
      { color: 'rgba(251, 146, 60, 0.7)', label: '阵风（节，虚线）' },
      { color: '#34d399', label: '水流速度（绿线）' },
      { color: '#f87171', label: '水流顶浪提醒（红点）' },
    ],
    rain: [
      { color: '#38bdf8', label: '过去14天实测降雨（蓝柱）' },
      { color: 'rgba(125, 211, 252, 0.5)', label: '未来7天预报降雨（浅蓝柱）' },
      { color: '#f59e0b', label: '雨水混浊影响曲线（越高越浑）' },
      { color: '#34d399', label: '附近河流水量变化（绿线）' },
    ],
  },
};

function t(key) {
  return STRINGS[state.lang]?.[key] ?? STRINGS.en[key] ?? key;
}

/* ─── Language Switching ─────────────────────────────────────────────────── */
function applyLanguage(lang, { syncUrl = false } = {}) {
  state.lang = lang;
  saveLang(lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  document.title = t('pageTitle');

  if (syncUrl) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('lang', lang);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }

  $('lang-en-btn').classList.toggle('active', lang === 'en');
  $('lang-zh-btn').classList.toggle('active', lang === 'zh');

  // Static labels
  $('brand-name').textContent = t('brandName');
  $('brand-sub').textContent = t('brandSub');
  $('toggle-lab-btn').textContent = t('modelLabBtn');
  $('refresh-btn-label').textContent = t('refreshBtn');
  $('swellmap-ref-link').textContent = t('compareSwellmap');
  $('overall-caption').textContent = t('diveScoreCaption');
  $('calm-title').textContent = t('calmTitle');
  $('vis-title').textContent = t('visTitle');
  $('windows-heading').textContent = t('windowsHeading');
  $('windows-sub').textContent = t('windowsSub');
  $('jump-now-btn').textContent = t('jumpNow');
  $('timeline-heading').textContent = t('timelineHeading');
  $('timeline-subtitle').textContent = t('timelineSub');
  $('tab-scores').textContent = t('tabScores');
  $('tab-waves').textContent = t('tabWaves');
  $('tab-wind').textContent = t('tabWind');
  $('tab-rain').textContent = t('tabRain');
  $('leg-exposed').textContent = t('compassExposed');
  $('leg-swell').textContent = t('compassSwell');
  $('leg-wind').textContent = t('compassWind');
  $('leg-current').textContent = t('compassCurrent');
  $('breakdown-title').textContent = t('breakdownTitle');
  $('provenance-title').textContent = t('provenanceTitle');
  $('provenance-sub').textContent = t('provenanceSub');
  $('gw-cam-title').textContent = t('gwCamTitle');
  $('gw-cam-sub').textContent = t('gwCamSub');
  $('tora-cam-title').textContent = t('toraCamTitle');
  $('tora-cam-sub').textContent = t('toraCamSub');
  $('gw-fallback-text').textContent = t('gwFallback');
  $('gw-open-link').textContent = t('gwOpenLink');
  $('tora-fallback-text').textContent = t('toraFallback');
  $('tora-open-link').textContent = t('toraOpenLink');
  $('plain-checklist-title').textContent = t('plainChecklistTitle');
  $('footer-left').innerHTML = t('footerLeft');
  $('footer-right').textContent = t('footerRight');
  $('hero-loading').textContent = t('loadingHero');

  // Show/hide advanced technical panels by default in Simplified Chinese
  const isZh = lang === 'zh';
  $('toggle-lab-btn').classList.toggle('hidden', isZh && !state.showTechnicalInZh);
  if (isZh && !state.showTechnicalInZh) {
    $('model-lab-panel').classList.add('hidden');
    $('toggle-lab-btn').classList.remove('active');
  }
  $('plain-checklist-panel').classList.toggle('hidden', !isZh || !state.scoredDataset);
  $('details-toggle-wrap').classList.toggle('hidden', !isZh);
  $('technical-inspector').classList.toggle('hidden', isZh && !state.showTechnicalInZh);
  $('toggle-details-btn').textContent = state.showTechnicalInZh ? t('hideDetailsBtn') : t('showDetailsBtn');
  $('toggle-details-btn').setAttribute('aria-expanded', String(state.showTechnicalInZh));

  chart.setLang(lang);
  renderSiteTabs();
  if (state.scoredDataset) {
    updateStatusBadge();
    renderHero();
    renderDailyWindows();
    renderPlainChecklist();
    renderChartLegend();
    renderInspector();
  } else {
    $('last-updated').textContent = t('loadingHeader');
  }
}

/* ─── Site Tabs ──────────────────────────────────────────────────────────── */
function renderSiteTabs() {
  const container = $('site-tabs');
  container.innerHTML = '';

  for (const site of state.sites) {
    const disp = getSiteDisplay(site, state.lang);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `site-tab${site.id === state.activeSiteId ? ' active' : ''}`;
    btn.innerHTML = `
      <span>${escapeHtml(disp.name)}</span>
      <span class="site-tab-bearing">${t('facesPrefix')} ${compassLabel(site.exposureBearing, state.lang)}</span>
    `;
    btn.addEventListener('click', () => selectSite(site.id));
    container.appendChild(btn);
  }

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'site-tab site-tab-add';
  addBtn.id = 'open-custom-site-btn';
  addBtn.textContent = t('addCustomSite');
  addBtn.addEventListener('click', () => $('custom-site-modal').classList.remove('hidden'));
  container.appendChild(addBtn);
}

function getActiveSite() {
  return state.sites.find(s => s.id === state.activeSiteId) || state.sites[0];
}

function updateStatusBadge() {
  if (!state.rawDataset) return;
  const updatedStr = new Date().toLocaleTimeString('en-NZ', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Pacific/Auckland',
  });
  if (state.lang === 'zh') {
    $('last-updated').textContent = `${t('updatedPrefix')} ${updatedStr} (新西兰时间)`;
    return;
  }
  const gm = state.rawDataset.gwrcMeta;
  const gwrcTag = gm?.available
    ? (gm.sourceMode === 'live' ? 'GWRC Live + ECMWF 9 km' : 'GWRC Snapshot + ECMWF 9 km')
    : 'ECMWF 9 km';
  $('last-updated').textContent = `Updated ${updatedStr} NZ · ${gwrcTag}`;
}

/* ─── Data Loading & Scoring ─────────────────────────────────────────────── */
async function selectSite(siteId, { forceRefresh = false } = {}) {
  state.activeSiteId = siteId;
  renderSiteTabs();
  const site = getActiveSite();

  const refLink = $('swellmap-ref-link');
  if (site.swellmapUrl) {
    refLink.href = site.swellmapUrl;
    refLink.classList.remove('hidden');
  } else {
    refLink.classList.add('hidden');
  }

  $('error-banner').classList.add('hidden');
  $('hero-loading').classList.remove('hidden');
  $('hero-content').classList.add('hidden');
  $('refresh-btn').classList.add('spinning');

  try {
    state.rawDataset = await fetchSiteDataset(site, { forceRefresh });
    recomputeAndRender({ resetSelection: true });
    updateStatusBadge();
  } catch (err) {
    $('hero-loading').classList.add('hidden');
    const eb = $('error-banner');
    eb.textContent = state.lang === 'zh'
      ? `暂时无法获取最新海况数据：${err.message}`
      : `Could not load ECMWF/Marine forecast: ${err.message}`;
    eb.classList.remove('hidden');
  } finally {
    $('refresh-btn').classList.remove('spinning');
  }
}

function recomputeAndRender({ resetSelection = false } = {}) {
  if (!state.rawDataset) return;
  state.scoredDataset = scoreDataset(state.rawDataset, state.tuning);

  if (resetSelection) {
    const nowHour = state.scoredDataset.scoredHours[state.scoredDataset.nowIdx];
    const todayWin = state.scoredDataset.dailyWindows[0];
    if (nowHour && nowHour.localHour >= 6 && nowHour.localHour <= 19) {
      state.selectedIdx = state.scoredDataset.nowIdx;
    } else if (todayWin) {
      state.selectedIdx = todayWin.bestIdx;
    } else {
      state.selectedIdx = state.scoredDataset.nowIdx;
    }
  }

  $('hero-loading').classList.add('hidden');
  $('hero-content').classList.remove('hidden');
  $('plain-checklist-panel').classList.toggle('hidden', state.lang !== 'zh');

  renderHero();
  renderDailyWindows();
  renderPlainChecklist();
  renderChartLegend();
  chart.setData(state.scoredDataset, state.selectedIdx);
  renderInspector();
}

/* ─── Hero Verdict + Compass ─────────────────────────────────────────────── */
function renderHero() {
  const ds = state.scoredDataset;
  if (!ds) return;
  const h = ds.scoredHours[state.selectedIdx] || ds.scoredHours[ds.nowIdx];
  const site = ds.site;
  const disp = getSiteDisplay(site, state.lang);
  const isZh = state.lang === 'zh';

  const isNow = state.selectedIdx === ds.nowIdx;
  const timeTag = isZh
    ? `${formatShortDate(h.dateKey, 'zh')} ${h.time.slice(11, 16)}`
    : `${formatShortDate(h.dateKey, 'en')} · ${h.time.slice(11, 16)} ${ds.timezoneAbbr}`;

  $('hero-eyebrow').innerHTML = `
    <span>${escapeHtml(disp.region)}</span>
    <span>·</span>
    <span>${isNow ? t('currentHour') : t('selectedHour')}: <strong>${timeTag}</strong></span>
    ${site.custom ? `<button type="button" class="btn" id="delete-custom-site-btn" style="padding:0.15rem 0.5rem;font-size:0.72rem;">${isZh ? '删除' : 'Remove'}</button>` : ''}
  `;

  if (site.custom) {
    $('delete-custom-site-btn')?.addEventListener('click', () => {
      deleteCustomSite(site.id);
      state.sites = getAllSites();
      selectSite(state.sites[0].id);
    });
  }

  $('hero-site-title').textContent = disp.name;

  const pill = $('hero-verdict-pill');
  if (!h.scores) {
    pill.textContent = isZh ? '历史降雨记录' : 'Rain History';
    pill.style.color = 'var(--text-muted)';
    $('hero-summary').textContent = isZh
      ? `这是过去几天的历史降雨记录（当时 3 天累计降雨约 ${h.rain72h.toFixed(0)} 毫米）。点击“回到现在”或上方未来日期即可查看潜水建议。`
      : `Historical catchment rain record (${h.catchmentRainMm.toFixed(1)} mm/h; 72h sum ${h.rain72h.toFixed(1)} mm; decayed runoff load ${h.rainLoadMm.toFixed(1)} mm).`;
    $('overall-score').textContent = '—';
    $('overall-score').style.color = 'var(--text-muted)';
    $('overall-rating').textContent = isZh ? '历史记录' : 'History';
    $('overall-rating').style.color = 'var(--text-muted)';
    $('calm-score').textContent = '—';
    $('calm-fill').style.width = '0%';
    $('calm-note').textContent = '';
    $('vis-score').textContent = '—';
    $('vis-fill').style.width = '0%';
    $('vis-note').textContent = '';
    $('quick-metrics').innerHTML = '';
    $('compass-slot').innerHTML = renderCompassSvg(site, h, state.lang);
    $('compass-caption').textContent = '';
    return;
  }

  const sc = h.scores;
  const vInfo = verdictInfo(sc.overall, state.lang);
  pill.textContent = vInfo.badge;
  pill.style.color = vInfo.color;

  $('overall-score').textContent = sc.overall;
  $('overall-score').style.color = vInfo.color;
  $('overall-rating').textContent = vInfo.short;
  $('overall-rating').style.color = vInfo.color;

  $('calm-score').textContent = isZh ? plainCalmLabelZh(sc.calm) : `${sc.calm}/100`;
  $('calm-score').style.color = meterColor(sc.calm);
  $('calm-fill').style.width = `${sc.calm}%`;
  $('calm-fill').style.background = meterColor(sc.calm);

  $('vis-score').textContent = isZh ? plainVisLabelZh(sc.vis).desc : `${sc.vis}/100`;
  $('vis-score').style.color = meterColor(sc.vis);
  $('vis-fill').style.width = `${sc.vis}%`;
  $('vis-fill').style.background = meterColor(sc.vis);

  const pfg = ds.gwrcMeta?.primaryFlowGauge;

  if (isZh) {
    const vz = plainVisLabelZh(sc.vis);
    $('hero-summary').textContent = buildChineseSummary(h, site, sc);
    $('calm-note').textContent = `平稳分 ${sc.calm}/100 · ${plainShelterZh(h.windDir, site.exposureBearing)}`;
    $('vis-note').textContent = `清澈分 ${sc.vis}/100 · 预计能看清 ${vz.range}`;

    const windKt = Math.round(h.windSpeedKt ?? 0);
    const waveM = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
    const riverState = pfg
      ? (pfg.latest > pfg.baseFlow * 1.4 ? '附近河水偏大（水偏浑）' : '附近河水水位正常')
      : (h.rain72h < 5 ? '近几天基本没下雨' : '近期有雨，水略受影响');

    $('quick-metrics').innerHTML = `
      <div class="q-metric">
        <span class="q-label">风力与风向</span>
        <span class="q-value">${plainWindStrengthZh(windKt)} · ${compassLabel(h.windDir, 'zh')}风 ${windKt} 节</span>
        <span class="q-sub">${plainShelterZh(h.windDir, site.exposureBearing)}</span>
      </div>
      <div class="q-metric">
        <span class="q-label">海浪高度</span>
        <span class="q-value">约 ${waveM} 米</span>
        <span class="q-sub">${plainWaveFeelZh(h.waveHeight, h.swellHeight)}</span>
      </div>
      <div class="q-metric">
        <span class="q-label">水温与水流</span>
        <span class="q-value">${h.sstC !== null ? `${h.sstC.toFixed(1)}°C` : '—'} · ${plainCurrentFeelZh(h.currentSpeedKt)}</span>
        <span class="q-sub">${h.currentSpeedKt !== null ? `流向${compassLabel(h.currentDir, 'zh')}` : ''}</span>
      </div>
      <div class="q-metric">
        <span class="q-label">近 3 天降雨与河水</span>
        <span class="q-value">${h.rain72h.toFixed(0)} 毫米</span>
        <span class="q-sub">${riverState}</span>
      </div>
    `;
    $('compass-caption').textContent = `潜点面朝${compassLabel(site.exposureBearing, 'zh')}方向（蓝色扇区为朝海面）`;
  } else {
    $('hero-summary').textContent = sc.summary;
    $('calm-note').textContent = `${windShelterLabel(h.windDir, site)} · steepness ${(h.waveSteepness * 100).toFixed(1)}%`;
    $('vis-note').textContent = `Est. ${sc.visEst.label} (${sc.visEst.band}) · ${h.rainLoadMm.toFixed(1)} mm rain load`;

    const rainBadge = ds.gwrcMeta?.rainAvailable ? 'GWRC Live + IFS' : 'ECMWF IFS';
    const riverSub = pfg
      ? `${pfg.label.split(' ')[0]} ${pfg.latest.toFixed(1)} m³/s (14d pk ${pfg.peak.toFixed(0)})`
      : `24h: ${h.rain24h.toFixed(1)} · 7d: ${h.rain7d.toFixed(1)} mm`;

    $('quick-metrics').innerHTML = `
      <div class="q-metric">
        <span class="q-label">Wind (ECMWF IFS)</span>
        <span class="q-value">${Math.round(h.windSpeedKt ?? 0)} kt ${bearingToCompass(h.windDir)}</span>
        <span class="q-sub">Gust ${Math.round(h.windGustKt ?? 0)} kt · exp ${Math.round((h.windExposure ?? 0) * 100)}%</span>
      </div>
      <div class="q-metric">
        <span class="q-label">Wave / Swell (WAM)</span>
        <span class="q-value">${(h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(2)} m · ${Math.round(h.wavePeriod ?? 0)} s</span>
        <span class="q-sub">Swell ${(h.swellHeight ?? 0).toFixed(1)}m ${bearingToCompass(h.swellDir)} · Chop ${(h.windWaveHeight ?? 0).toFixed(1)}m</span>
      </div>
      <div class="q-metric">
        <span class="q-label">Current &amp; Water</span>
        <span class="q-value">${h.currentSpeedKt !== null ? `${h.currentSpeedKt.toFixed(2)} kt → ${bearingToCompass(h.currentDir)}` : '—'}</span>
        <span class="q-sub">${h.sstC !== null ? `${h.sstC.toFixed(1)}°C SST` : ''}${h.seaLevelM !== null ? ` · Tide ${h.seaLevelM >= 0 ? '+' : ''}${h.seaLevelM.toFixed(2)}m` : ''}</span>
      </div>
      <div class="q-metric">
        <span class="q-label">Runoff (${rainBadge})</span>
        <span class="q-value">${h.rain72h.toFixed(1)} mm <span style="font-size:0.74rem;font-weight:500;color:var(--text-muted)">72h</span></span>
        <span class="q-sub">${escapeHtml(riverSub)}</span>
      </div>
    `;
    $('compass-caption').textContent =
      `Faces ${site.exposureBearing}° (${bearingToCompass(site.exposureBearing)}) · ±${site.exposureHalfAngle}° exposed`;
  }

  $('compass-slot').innerHTML = renderCompassSvg(site, h, state.lang);
}

function meterColor(val) {
  if (val >= 80) return 'var(--rating-epic)';
  if (val >= 65) return 'var(--rating-good)';
  if (val >= 45) return 'var(--rating-marginal)';
  return 'var(--rating-poor)';
}

/* ─── Plain-Language Checklist (Simplified Chinese) ──────────────────────── */
function renderPlainChecklist() {
  if (state.lang !== 'zh' || !state.scoredDataset) return;
  const ds = state.scoredDataset;
  const h = ds.scoredHours[state.selectedIdx] || ds.scoredHours[ds.nowIdx];
  const disp = getSiteDisplay(ds.site, 'zh');

  $('plain-checklist-sub').textContent = `${formatShortDate(h.dateKey, 'zh')} ${h.time.slice(11, 16)} · ${disp.name}`;
  $('plain-site-notes').textContent = disp.notes;

  const grid = $('plain-checklist-grid');
  if (!h.scores) {
    grid.innerHTML = `<p class="panel-sub">请选择今天或未来 7 天的时段查看潜水建议。</p>`;
    return;
  }

  const bullets = buildChineseBullets(h, ds.site, h.scores, ds.gwrcMeta);
  grid.innerHTML = bullets.map(b => `
    <div class="checklist-item">
      <span class="checklist-dot ${b.tone}" aria-hidden="true"></span>
      <div>
        <div class="checklist-item-title">${escapeHtml(b.title)}</div>
        <div class="checklist-item-text">${escapeHtml(b.text)}</div>
      </div>
    </div>
  `).join('');
}

/* ─── Daily Best Daylight Windows Strip ──────────────────────────────────── */
function renderDailyWindows() {
  const strip = $('windows-strip');
  strip.innerHTML = '';
  const ds = state.scoredDataset;
  if (!ds) return;
  const isZh = state.lang === 'zh';

  for (const win of ds.dailyWindows) {
    const bh = win.bestHour;
    const sc = bh.scores;
    const vInfo = verdictInfo(sc.overall, state.lang);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'day-card';
    card.dataset.dateKey = win.dateKey;

    const slotText = win.windowStart === win.windowEnd
      ? `${t('dayPeak')} ${pad2(win.windowStart)}:00`
      : `${t('dayBest')} ${pad2(win.windowStart)}:00–${pad2(win.windowEnd)}:00`;

    const detailLine = isZh
      ? `${plainWindStrengthZh(bh.windSpeedKt)} · ${(bh.waveHeight ?? 0).toFixed(1)}米 · ${plainVisLabelZh(sc.vis).compact}`
      : `${Math.round(bh.windSpeedKt ?? 0)}kt ${bearingToCompass(bh.windDir)} · ${(bh.waveHeight ?? 0).toFixed(1)}m · ${sc.visEst.label}`;

    card.innerHTML = `
      <div class="day-card-top">
        <span class="day-name">${formatDayLabel(win.dateKey, state.lang)}</span>
        <span class="day-verdict" style="color:${vInfo.color}">${isZh ? `${vInfo.short} ${sc.overall}` : sc.overall}</span>
      </div>
      <div class="day-slot">${slotText}</div>
      <div class="day-bars">
        <span class="mini-stat">${t('dayCalm')} ${sc.calm}</span>
        <span class="mini-stat">${t('dayVis')} ${sc.vis}</span>
      </div>
      <div class="day-detail">${detailLine}</div>
    `;
    card.addEventListener('click', () => {
      state.selectedIdx = win.bestIdx;
      chart.setSelectedIndex(win.bestIdx);
      renderHero();
      renderPlainChecklist();
      renderInspector();
      highlightActiveDayCard();
    });
    strip.appendChild(card);
  }
  highlightActiveDayCard();
}

function highlightActiveDayCard() {
  const ds = state.scoredDataset;
  if (!ds) return;
  const activeDate = ds.scoredHours[state.selectedIdx]?.dateKey;
  $('windows-strip').querySelectorAll('.day-card').forEach(el => {
    el.classList.toggle('active', el.dataset.dateKey === activeDate);
  });
}

/* ─── Chart Legend & Mode Switching ──────────────────────────────────────── */
function renderChartLegend() {
  const langLegends = LEGENDS[state.lang] || LEGENDS.en;
  const items = langLegends[state.chartMode] || [];
  $('chart-legend').innerHTML = items.map(it =>
    `<span class="legend-item"><span class="swatch" style="background:${it.color}"></span>${it.label}</span>`
  ).join('');

  if (state.lang === 'zh') {
    $('chart-hint-left').textContent = state.chartMode === 'rain'
      ? '过去 14 天为当地雨量与河流水位站实测，未来 7 天为天气预报。'
      : '深色区域表示夜间（20:00–06:00），点击图表任意位置可查看当时海况。';
    $('chart-hint-right').textContent = '';
    return;
  }

  $('chart-hint-left').textContent = state.chartMode === 'rain'
    ? 'Past 14d uses live GWRC tipping-bucket rain & river flow gauges; future 7d continues seamlessly with ECMWF IFS 9 km.'
    : 'Shaded bands mark night hours (20:00–06:00). Click any hour to lock the physics inspector.';

  if (state.scoredDataset) {
    const g = state.scoredDataset.gridMeta;
    const gm = state.scoredDataset.gwrcMeta;
    const flowNote = gm?.primaryFlowGauge
      ? ` · ${gm.primaryFlowGauge.label}: ${gm.primaryFlowGauge.latest.toFixed(1)} m³/s (14d peak ${gm.primaryFlowGauge.peak.toFixed(1)})`
      : '';
    $('chart-hint-right').textContent =
      `IFS (${g.atmosLat.toFixed(2)}, ${g.atmosLon.toFixed(2)}) · WAM (${g.marineLat.toFixed(2)}, ${g.marineLon.toFixed(2)})${flowNote}`;
  }
}

/* ─── Hour Physics Breakdown & Provenance (Technical) ────────────────────── */
function renderInspector() {
  const ds = state.scoredDataset;
  if (!ds) return;
  const h = ds.scoredHours[state.selectedIdx] || ds.scoredHours[ds.nowIdx];
  const site = ds.site;
  const disp = getSiteDisplay(site, state.lang);

  $('breakdown-time').textContent = `${formatShortDate(h.dateKey, state.lang)} ${h.time.slice(11, 16)} ${ds.timezoneAbbr}`;
  $('site-notes').textContent = disp.notes || '';

  const factorList = $('factor-list');
  if (!h.scores) {
    factorList.innerHTML = `<p class="panel-sub">${state.lang === 'zh' ? '请选择今天或未来 7 天的时段。' : 'Select a point within the last 72h or next 7 days to view full wave, current, and chop deductions.'}</p>`;
  } else {
    factorList.innerHTML = h.scores.factors.map(f => {
      const pct = Math.min(100, Math.abs(f.penalty) * 2);
      const isBonus = f.penalty < 0;
      const barColor = isBonus
        ? 'var(--rating-epic)'
        : f.penalty >= 22
          ? 'var(--rating-poor)'
          : f.penalty >= 10
            ? 'var(--rating-marginal)'
            : 'var(--accent)';
      const sign = isBonus ? `+${Math.abs(f.penalty)}` : `-${f.penalty}`;
      return `
        <div class="factor-row">
          <span class="factor-name">${escapeHtml(f.label)}</span>
          <span class="factor-val" style="color:${barColor}">${sign} pts</span>
          <div class="factor-bar-bg"><div class="factor-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
        </div>
      `;
    }).join('');
  }

  const g = ds.gridMeta;
  const gm = ds.gwrcMeta;
  const okRainGauges = (gm?.rainGauges || []).filter(r => r.ok);
  const okFlowGauges = (gm?.flowGauges || []).filter(r => r.ok);

  const gwrcRainText = okRainGauges.length > 0
    ? `${okRainGauges.map(r => `${r.label}: ${r.sum14d.toFixed(1)} mm`).join(' · ')} (14d weighted ${gm.past14dGwrcRainSum} mm vs ECMWF ${gm.past14dEcmwfRainSum} mm)`
    : 'Unavailable — using ECMWF IFS 9 km inland points';

  const gwrcFlowRow = okFlowGauges.length > 0
    ? `
      <tr>
        <td>River Flow (14d)</td>
        <td><span class="model-tag">GWRC Hilltop Live</span></td>
        <td>${okFlowGauges.map(f => `<span class="mono">${f.latest.toFixed(1)} m³/s</span> <span class="panel-sub">${escapeHtml(f.label)} (14d pk ${f.peak.toFixed(1)}, base ${f.baseFlow})</span>`).join(' · ')}</td>
      </tr>
    `
    : '';

  $('provenance-body').innerHTML = `
    <tr>
      <td>Wind &amp; Gusts</td>
      <td><span class="model-tag">ECMWF IFS 9 km</span></td>
      <td class="mono">${h.windSpeedKt !== null ? `${h.windSpeedKt.toFixed(1)} kt (gust ${(h.windGustKt ?? 0).toFixed(1)}) @ ${Math.round(h.windDir ?? 0)}°` : '—'}</td>
    </tr>
    <tr>
      <td>Total Sea Wave</td>
      <td><span class="model-tag">ECMWF WAM 9 km</span></td>
      <td class="mono">${h.ecmwfWaveHeight !== null ? `${h.ecmwfWaveHeight.toFixed(2)} m @ ${(h.wavePeriod ?? 0).toFixed(1)} s (${Math.round(h.waveDir ?? 0)}°)` : '—'}</td>
    </tr>
    <tr>
      <td>Wind-Wave / Swell</td>
      <td><span class="model-tag">MFWAM 9 km</span></td>
      <td class="mono">Chop ${(h.windWaveHeight ?? 0).toFixed(2)} m @ ${(h.windWavePeriod ?? 0).toFixed(1)} s · Swell ${(h.swellHeight ?? 0).toFixed(2)} m @ ${(h.swellPeriod ?? 0).toFixed(1)} s ${bearingToCompass(h.swellDir)}</td>
    </tr>
    <tr>
      <td>Ocean Current</td>
      <td><span class="model-tag">Mercator 9 km</span></td>
      <td class="mono">${h.currentSpeedKt !== null ? `${h.currentSpeedKt.toFixed(2)} kt (${h.currentSpeedMs.toFixed(2)} m/s) → ${Math.round(h.currentDir ?? 0)}°` : '—'}</td>
    </tr>
    <tr>
      <td>Rain Gauges (14d)</td>
      <td><span class="model-tag">${okRainGauges.length > 0 ? 'GWRC Hilltop Live' : 'ECMWF IFS 9 km'}</span></td>
      <td><span class="mono">${h.rainLoadMm.toFixed(1)} mm</span> load · <span class="panel-sub">${escapeHtml(gwrcRainText)}</span></td>
    </tr>
    ${gwrcFlowRow}
    <tr>
      <td>Grid Cells</td>
      <td><span class="model-tag">Open-Meteo</span></td>
      <td class="mono">IFS ${g.atmosLat.toFixed(2)}, ${g.atmosLon.toFixed(2)} · WAM ${g.marineLat.toFixed(2)}, ${g.marineLon.toFixed(2)}</td>
    </tr>
  `;
}

/* ─── Model Lab Sliders ──────────────────────────────────────────────────── */
const SLIDERS = [
  {
    key: 'maxComfortWindKt',
    label: 'Onshore Wind Limit',
    min: 8, max: 24, step: 1,
    fmt: v => `${v} kt`,
    help: 'Onshore wind speed where surface chop becomes uncomfortable.',
  },
  {
    key: 'maxComfortSwellM',
    label: 'Exposed Swell Limit',
    min: 0.8, max: 2.8, step: 0.1,
    fmt: v => `${v.toFixed(1)} m`,
    help: 'Exposed swell height where reef surge gets too strong.',
  },
  {
    key: 'runoffHalfLifeScale',
    label: 'Rain Clearing Time',
    min: 0.5, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'Scales site runoff half-life (>100% means silt lingers longer).',
  },
  {
    key: 'rainSensitivityScale',
    label: 'Rain Tolerance',
    min: 0.5, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'Higher = catchment needs more mm of rain to drop visibility.',
  },
  {
    key: 'swellStirWeight',
    label: '72h Swell Stir Weight',
    min: 0.2, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'How strongly past 72h swell resuspends seabed sediment.',
  },
  {
    key: 'calmVsVisBias',
    label: 'Calm / Vis Weight',
    min: 0.25, max: 0.75, step: 0.05,
    fmt: v => `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}%`,
    help: 'Trade-off between prioritizing flat water vs clear visibility.',
  },
];

function renderTuningControls() {
  const wrap = $('tuning-controls');
  wrap.innerHTML = '';

  for (const cfg of SLIDERS) {
    const group = document.createElement('div');
    group.className = 'slider-group';
    const val = state.tuning[cfg.key];
    group.innerHTML = `
      <div class="slider-head">
        <label for="sl-${cfg.key}">${cfg.label}</label>
        <span class="mono" id="sl-val-${cfg.key}">${cfg.fmt(val)}</span>
      </div>
      <input id="sl-${cfg.key}" type="range" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" value="${val}" />
      <span class="slider-help">${cfg.help}</span>
    `;
    const input = group.querySelector('input');
    input.addEventListener('input', () => {
      const next = parseFloat(input.value);
      state.tuning[cfg.key] = next;
      $(`sl-val-${cfg.key}`).textContent = cfg.fmt(next);
      saveTuning(state.tuning);
      recomputeAndRender({ resetSelection: false });
    });
    wrap.appendChild(group);
  }
}

/* ─── Lightbox & Modals ──────────────────────────────────────────────────── */
function openLightbox(src, caption) {
  $('lightbox-img').src = src;
  $('lightbox-img').alt = caption;
  $('lightbox-caption').textContent = caption;
  $('lightbox').classList.remove('hidden');
}

function closeLightbox() {
  $('lightbox').classList.add('hidden');
}

$('lightbox').addEventListener('click', closeLightbox);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeLightbox();
    $('custom-site-modal').classList.add('hidden');
  }
});

/* ─── Event Wiring ───────────────────────────────────────────────────────── */
$('lang-en-btn').addEventListener('click', () => applyLanguage('en', { syncUrl: true }));
$('lang-zh-btn').addEventListener('click', () => applyLanguage('zh', { syncUrl: true }));

$('toggle-details-btn').addEventListener('click', () => {
  state.showTechnicalInZh = !state.showTechnicalInZh;
  applyLanguage(state.lang);
});

$('toggle-lab-btn').addEventListener('click', () => {
  const panel = $('model-lab-panel');
  const open = panel.classList.toggle('hidden') === false;
  $('toggle-lab-btn').classList.toggle('active', open);
  $('toggle-lab-btn').setAttribute('aria-expanded', String(open));
});

$('reset-tuning-btn').addEventListener('click', () => {
  state.tuning = { ...DEFAULT_TUNING };
  saveTuning(state.tuning);
  renderTuningControls();
  recomputeAndRender({ resetSelection: false });
});

$('refresh-btn').addEventListener('click', () => {
  selectSite(state.activeSiteId, { forceRefresh: true });
  loadBeaconHillWebcams($('gw-cam-grid'), $('gw-cam-fallback'), openLightbox);
  refreshToraWebcam($('tora-cam-img'), $('tora-cam-error'));
});

$('jump-now-btn').addEventListener('click', () => {
  if (!state.scoredDataset) return;
  state.selectedIdx = state.scoredDataset.nowIdx;
  chart.setSelectedIndex(state.selectedIdx);
  renderHero();
  renderPlainChecklist();
  renderInspector();
  highlightActiveDayCard();
});

document.querySelectorAll('.chart-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chart-tab').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    state.chartMode = btn.dataset.mode;
    renderChartLegend();
    chart.setMode(state.chartMode);
  });
});

// Custom site modal
const closeCustomModal = () => $('custom-site-modal').classList.add('hidden');
$('close-site-modal-btn').addEventListener('click', closeCustomModal);
$('cancel-site-modal-btn').addEventListener('click', closeCustomModal);

$('custom-site-form').addEventListener('submit', e => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const name = String(fd.get('name')).trim();
  const siteLat = parseFloat(fd.get('siteLat'));
  const siteLon = parseFloat(fd.get('siteLon'));
  const exposureBearing = ((parseFloat(fd.get('exposureBearing')) % 360) + 360) % 360;
  const runoffHalfLifeHours = parseFloat(fd.get('runoffHalfLifeHours'));
  const catchLat = parseFloat(fd.get('catchLat'));
  const catchLon = parseFloat(fd.get('catchLon'));

  const id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) + '-' + Date.now().toString(36).slice(-3);
  const site = {
    id,
    name,
    region: state.lang === 'zh' ? '自定义潜点' : 'Custom Dive Site',
    custom: true,
    siteLat,
    siteLon,
    marineLat: siteLat,
    marineLon: siteLon,
    exposureBearing,
    exposureHalfAngle: 62,
    minSwellDiffraction: 0.24,
    minWindShelter: 0.28,
    runoffHalfLifeHours,
    swellStirHalfLifeHours: 24,
    rainSensitivityMm: 35,
    catchments: [{ name: `${name} Catchment`, lat: catchLat, lon: catchLon, weight: 1.0 }],
    notes: `Custom site facing ${exposureBearing}° (${bearingToCompass(exposureBearing)}) with ${runoffHalfLifeHours}h catchment runoff half-life.`,
    swellmapUrl: `https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=${siteLon}&lat=${siteLat}&dataset=ECMWF`,
  };
  saveCustomSite(site);
  state.sites = getAllSites();
  closeCustomModal();
  selectSite(site.id, { forceRefresh: true });
});

$('tora-cam-img').addEventListener('click', e => {
  if (e.currentTarget.src) openLightbox(e.currentTarget.src, state.lang === 'zh' ? '托拉海岸实时监控' : 'Tora–Martinborough Live');
});

/* ─── Helpers ────────────────────────────────────────────────────────────── */
function pad2(n) { return String(n).padStart(2, '0'); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

/* ─── Boot ───────────────────────────────────────────────────────────────── */
renderTuningControls();
applyLanguage(state.lang);
selectSite(state.activeSiteId);
loadBeaconHillWebcams($('gw-cam-grid'), $('gw-cam-fallback'), openLightbox);
refreshToraWebcam($('tora-cam-img'), $('tora-cam-error'));
