/**
 * Main application controller for DonDive ECMWF
 * Supports Diving (潜水) & Boat Fishing (出海钓鱼) modes in EN & 简体中文.
 */

import { getSitesForMode, saveCustomSite, deleteCustomSite } from './sites.js';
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
  loadBenchmarks,
  getBenchmarkForHour,
  getBenchmarkForDay,
  ratingBandEn,
  ratingBandZh,
  ratingColor10,
  formatRating10,
} from './benchmarks.js';
import {
  getInitialLang,
  saveLang,
  getInitialMode,
  saveMode,
  STRINGS,
  getSiteDisplay,
  compassLabel,
  verdictInfo,
  plainCalmLabelZh,
  plainBoatSeaZh,
  plainFishabilityZh,
  plainVisLabelZh,
  plainWindStrengthZh,
  plainShelterZh,
  plainWaveFeelZh,
  plainCurrentFeelZh,
  plainTideZh,
  plainTideEn,
  plainPressureZh,
  buildChineseSummary,
  buildChineseFishingSummary,
  buildChineseBullets,
  buildChineseFishingBullets,
} from './i18n.js';

const $ = id => document.getElementById(id);

const initialMode = getInitialMode();
const state = {
  lang: getInitialLang(),
  mode: initialMode, // 'diving' | 'fishing'
  showTechnicalInZh: false,
  sites: getSitesForMode(initialMode),
  activeSiteIdByMode: {
    diving: 'pencarrow',
    fishing: '78m-rise',
  },
  activeSiteId: initialMode === 'fishing' ? '78m-rise' : 'pencarrow',
  rawDataset: null,
  scoredDataset: null,
  benchmarks: null,
  selectedIdx: 0,
  chartMode: 'scores',
  scheduleStep: '1h', // '1h' | '3h'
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
    renderDaySchedule();
    renderPlainChecklist();
    renderInspector();
    highlightActiveDayCard();
  },
});

function getChartLegends(lang, activityMode) {
  const isFish = activityMode === 'fishing';
  if (lang === 'zh') {
    return {
      scores: isFish
        ? [
            { color: '#2dd4bf', label: '出海综合分（越高越稳越好钓）' },
            { color: '#38bdf8', label: '出海平稳度（虚线）' },
            { color: '#f59e0b', label: '水流与作钓分（点线）' },
          ]
        : [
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
        { color: '#f87171', label: '水流顶浪急流提醒（红点）' },
      ],
      rain: [
        { color: '#38bdf8', label: '过去14天实测降雨（蓝柱）' },
        { color: 'rgba(125, 211, 252, 0.5)', label: '未来7天预报降雨（浅蓝柱）' },
        { color: '#f59e0b', label: '雨水混浊影响曲线（越高越浑）' },
        { color: '#34d399', label: '附近河流水量变化（绿线）' },
      ],
      tide: [
        { color: '#38bdf8', label: '潮汐高度变化（蓝线，涨潮/退潮）' },
        { color: '#f59e0b', label: '大气压走势（橙虚线，骤降代表要变天）' },
      ],
    };
  }
  return {
    scores: isFish
      ? [
          { color: '#2dd4bf', label: 'Overall Fishing Score (safety-first)' },
          { color: '#38bdf8', label: 'Boat Sea Comfort (dashed)' },
          { color: '#f59e0b', label: 'Drift & Bite Conditions (dotted)' },
        ]
      : [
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
      { color: '#f87171', label: 'Wind/Wave Opposing Current (Rip / Steepening)' },
    ],
    rain: [
      { color: '#38bdf8', label: 'GWRC Live Rain Gauges (past 14d, bars)' },
      { color: 'rgba(125, 211, 252, 0.5)', label: 'ECMWF IFS 9 km Rain Forecast (bars)' },
      { color: '#f59e0b', label: 'Decayed Runoff Load (mm)' },
      { color: '#34d399', label: 'GWRC River Flow (m³/s, normalized)' },
    ],
    tide: [
      { color: '#38bdf8', label: 'Sea Level / Tide Cycle (m vs MSL)' },
      { color: '#f59e0b', label: 'Barometric Pressure (hPa, dashed — normalized)' },
    ],
  };
}

function t(key) {
  return STRINGS[state.lang]?.[key] ?? STRINGS.en[key] ?? key;
}

function syncUrlParams() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', state.lang);
    url.searchParams.set('mode', state.mode);
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

/* ─── Mode & Language Switching ──────────────────────────────────────────── */
function applyModeAndLanguage({ syncUrl = false, reloadSite = false } = {}) {
  const lang = state.lang;
  const isZh = lang === 'zh';
  const isFish = state.mode === 'fishing';

  saveLang(lang);
  saveMode(state.mode);
  if (syncUrl) syncUrlParams();

  document.documentElement.lang = isZh ? 'zh-Hans' : 'en';
  document.title = t('pageTitle');

  // Topbar toggles
  $('lang-en-btn').classList.toggle('active', !isZh);
  $('lang-zh-btn').classList.toggle('active', isZh);
  $('mode-diving-btn').classList.toggle('active', !isFish);
  $('mode-diving-btn').setAttribute('aria-selected', String(!isFish));
  $('mode-fishing-btn').classList.toggle('active', isFish);
  $('mode-fishing-btn').setAttribute('aria-selected', String(isFish));

  // Mode labels
  $('mode-diving-btn').textContent = t('modeDiving');
  $('mode-fishing-btn').textContent = t('modeFishing');

  // Static labels adapted to mode + language
  $('brand-name').textContent = t('brandName');
  $('brand-sub').textContent = t('brandSub');
  $('toggle-lab-btn').textContent = t('modelLabBtn');
  $('refresh-btn-label').textContent = t('refreshBtn');
  $('swellmap-ref-link').textContent = t('compareSwellmap');
  $('metservice-ref-link').textContent = t('compareMetservice');

  $('overall-caption').textContent = isFish ? t('fishScoreCaption') : t('diveScoreCaption');
  $('calm-title').textContent = isFish ? t('boatSeaTitle') : t('calmTitle');
  $('vis-title').textContent = isFish ? t('fishabilityTitle') : t('visTitle');

  $('windows-heading').textContent = isFish ? t('windowsHeadingFish') : t('windowsHeading');
  $('windows-sub').textContent = isFish ? t('windowsSubFish') : t('windowsSub');
  $('schedule-sub').textContent = t('scheduleSub');
  $('step-3h-btn').textContent = t('step3h');
  $('step-1h-btn').textContent = t('step1h');
  $('jump-now-btn').textContent = t('jumpNow');

  $('timeline-heading').textContent = isFish ? t('timelineHeadingFish') : t('timelineHeading');
  $('timeline-subtitle').textContent = t('timelineSub');
  $('tab-scores').textContent = isFish ? t('tabScoresFish') : t('tabScores');
  $('tab-waves').textContent = isFish ? t('tabWavesFish') : t('tabWaves');
  $('tab-wind').textContent = t('tabWind');

  // 4th chart tab switches dynamically between Rain (diving) and Tide & Pressure (fishing)
  const fourthTab = $('tab-rain');
  fourthTab.dataset.mode = isFish ? 'tide' : 'rain';
  fourthTab.textContent = isFish ? t('tabTide') : t('tabRain');
  if (isFish && state.chartMode === 'rain') {
    state.chartMode = 'tide';
  } else if (!isFish && state.chartMode === 'tide') {
    state.chartMode = 'rain';
  }
  document.querySelectorAll('.chart-tab[data-mode]').forEach(b => {
    const active = b.dataset.mode === state.chartMode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });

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

  state.sites = getSitesForMode(state.mode);
  chart.setLang(lang);
  chart.setMode(state.chartMode);
  renderSiteTabs();

  if (reloadSite) {
    const remembered = state.activeSiteIdByMode[state.mode];
    const targetId = state.sites.some(s => s.id === remembered) ? remembered : state.sites[0].id;
    selectSite(targetId);
  } else if (state.scoredDataset) {
    updateStatusBadge();
    renderHero();
    renderDailyWindows();
    renderDaySchedule();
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
    const subTag = site.openOcean
      ? (site.depthLabel || t('openSeaTag'))
      : `${t('facesPrefix')} ${compassLabel(site.exposureBearing, state.lang)}`;
    btn.innerHTML = `
      <span>${escapeHtml(disp.name)}</span>
      <span class="site-tab-bearing">${escapeHtml(subTag)}</span>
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
  state.activeSiteIdByMode[state.mode] = siteId;
  renderSiteTabs();
  const site = getActiveSite();

  const refLink = $('swellmap-ref-link');
  if (site.swellmapUrl) {
    refLink.href = site.swellmapUrl;
    refLink.classList.remove('hidden');
  } else {
    refLink.classList.add('hidden');
  }

  const msLink = $('metservice-ref-link');
  if (site.metserviceUrl) {
    msLink.href = site.metserviceUrl;
    msLink.classList.remove('hidden');
  } else {
    msLink.classList.add('hidden');
  }

  $('error-banner').classList.add('hidden');
  $('hero-loading').classList.remove('hidden');
  $('hero-content').classList.add('hidden');
  $('refresh-btn').classList.add('spinning');

  try {
    const [dataset, benchmarks] = await Promise.all([
      fetchSiteDataset(site, { forceRefresh }),
      loadBenchmarks({ forceRefresh }),
    ]);
    state.rawDataset = dataset;
    if (benchmarks) state.benchmarks = benchmarks;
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
    const minDayHour = state.mode === 'fishing' ? 5 : 6;
    if (nowHour && nowHour.localHour >= minDayHour && nowHour.localHour <= 19) {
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
  renderDaySchedule();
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
  const isFish = site.activity === 'fishing';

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
      state.sites = getSitesForMode(state.mode);
      selectSite(state.sites[0].id);
    });
  }

  $('hero-site-title').textContent = disp.name;

  const pill = $('hero-verdict-pill');
  if (!h.scores) {
    pill.textContent = isZh ? '历史降雨记录' : 'Rain History';
    pill.style.color = 'var(--text-muted)';
    $('hero-summary').textContent = isZh
      ? `这是过去几天的历史降雨记录（当时 3 天累计降雨约 ${h.rain72h.toFixed(0)} 毫米）。点击“回到现在”或上方未来日期即可查看建议。`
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
    $('benchmark-strip').classList.add('hidden');
    $('benchmark-strip').innerHTML = '';
    $('compass-slot').innerHTML = renderCompassSvg(site, h, state.lang);
    $('compass-caption').textContent = '';
    return;
  }

  const sc = h.scores;
  const vInfo = verdictInfo(sc.overall, state.lang, isFish ? 'fishing' : 'diving');
  pill.textContent = vInfo.badge;
  pill.style.color = vInfo.color;

  $('overall-score').textContent = sc.overall;
  $('overall-score').style.color = vInfo.color;
  $('overall-rating').textContent = vInfo.short;
  $('overall-rating').style.color = vInfo.color;

  $('calm-fill').style.width = `${sc.calm}%`;
  $('calm-fill').style.background = meterColor(sc.calm);
  $('calm-score').style.color = meterColor(sc.calm);

  $('vis-fill').style.width = `${sc.vis}%`;
  $('vis-fill').style.background = meterColor(sc.vis);
  $('vis-score').style.color = meterColor(sc.vis);

  const windKt = Math.round(h.windSpeedKt ?? 0);
  const gustKt = Math.round(h.windGustKt ?? windKt);
  const waveM = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);

  if (isFish) {
    if (isZh) {
      $('hero-summary').textContent = buildChineseFishingSummary(h, site, sc);
      $('calm-score').textContent = plainBoatSeaZh(sc.calm);
      $('calm-note').textContent = `平稳分 ${sc.calm}/100 · ${plainShelterZh(h.windDir, site.exposureBearing, site.openOcean)}`;
      $('vis-score').textContent = plainFishabilityZh(sc.vis);
      $('vis-note').textContent = `作钓分 ${sc.vis}/100 · ${plainTideZh(h.tideState)}`;

      const ripWarn = (h.opposingCurrentFactor ?? 0) > 0.35 && (h.currentSpeedKt ?? 0) >= 0.7
        ? '注意：风浪顶水流'
        : `流向${compassLabel(h.currentDir, 'zh')}`;

      $('quick-metrics').innerHTML = `
        <div class="q-metric">
          <span class="q-label">风力与阵风</span>
          <span class="q-value">${plainWindStrengthZh(windKt)} · ${compassLabel(h.windDir, 'zh')}风 ${windKt}节</span>
          <span class="q-sub">阵风 ${gustKt}节 · ${plainShelterZh(h.windDir, site.exposureBearing, site.openOcean)}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">海浪与碎浪</span>
          <span class="q-value">约 ${waveM} 米</span>
          <span class="q-sub">${plainWaveFeelZh(h.waveHeight, h.swellHeight)}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">水流与下钩</span>
          <span class="q-value">${h.currentSpeedKt !== null ? `${h.currentSpeedKt.toFixed(1)} 节` : '—'} · ${plainCurrentFeelZh(h.currentSpeedKt)}</span>
          <span class="q-sub">${ripWarn}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">潮汐、气压与水温</span>
          <span class="q-value">${plainTideZh(h.tideState)} · ${h.sstC !== null ? `${h.sstC.toFixed(1)}°C` : '—'}</span>
          <span class="q-sub">${plainPressureZh(h.pressureHpa, h.pressureTrend6h)}</span>
        </div>
      `;
      $('compass-caption').textContent = site.openOcean
        ? `外海开阔海域（水深 ${site.depthLabel || '深水'}）· 各向风浪均无遮挡`
        : `朝向${compassLabel(site.exposureBearing, 'zh')}（蓝色扇区为朝海面）`;
    } else {
      $('hero-summary').textContent = sc.summary;
      $('calm-score').textContent = `${sc.calm}/100`;
      const msEq = sc.boatingRating10 ? `Boating eq. ${sc.boatingRating10}/10 · ` : '';
      $('calm-note').textContent = `${msEq}${site.openOcean ? 'Open Cook Strait' : windShelterLabel(h.windDir, site)} · steepness ${(h.waveSteepness * 100).toFixed(1)}%`;
      $('vis-score').textContent = `${sc.vis}/100`;
      $('vis-note').textContent = `${h.driftLabel || 'Drift'} · ${plainTideEn(h.tideState)}`;

      const pTrend = (h.pressureTrend6h ?? 0) >= 0 ? `+${h.pressureTrend6h ?? 0}` : `${h.pressureTrend6h}`;
      $('quick-metrics').innerHTML = `
        <div class="q-metric">
          <span class="q-label">Wind &amp; Gusts (IFS)</span>
          <span class="q-value">${windKt} kt ${bearingToCompass(h.windDir)}</span>
          <span class="q-sub">Gust ${gustKt} kt · ${site.openOcean ? 'Open sea' : `exp ${Math.round((h.windExposure ?? 0) * 100)}%`}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">Sea &amp; Chop (WAM)</span>
          <span class="q-value">${(h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(2)} m · ${Math.round(h.wavePeriod ?? 0)} s</span>
          <span class="q-sub">Chop ${(h.windWaveHeight ?? 0).toFixed(1)}m · Swell ${(h.swellHeight ?? 0).toFixed(1)}m ${bearingToCompass(h.swellDir)}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">Current &amp; Rip</span>
          <span class="q-value">${h.currentSpeedKt !== null ? `${h.currentSpeedKt.toFixed(2)} kt → ${bearingToCompass(h.currentDir)}` : '—'}</span>
          <span class="q-sub">${(h.opposingCurrentFactor ?? 0) > 0.35 ? '⚠ Opposing waves (rip)' : (h.driftLabel || '')}</span>
        </div>
        <div class="q-metric">
          <span class="q-label">Tide &amp; Barometer</span>
          <span class="q-value">${h.pressureHpa !== null ? `${Math.round(h.pressureHpa)} hPa` : '—'} <span style="font-size:0.74rem;font-weight:500;color:var(--text-muted)">(${pTrend}/6h)</span></span>
          <span class="q-sub">${plainTideEn(h.tideState)}${h.sstC !== null ? ` · ${h.sstC.toFixed(1)}°C SST` : ''}</span>
        </div>
      `;
      $('compass-caption').textContent = site.openOcean
        ? `Open offshore bank (${site.depthLabel}) · exposed all round`
        : `Faces ${site.exposureBearing}° (${bearingToCompass(site.exposureBearing)}) · ±${site.exposureHalfAngle}° exposed`;
    }
  } else {
    // DIVING MODE
    const pfg = ds.gwrcMeta?.primaryFlowGauge;
    if (isZh) {
      const vz = plainVisLabelZh(sc.vis);
      $('hero-summary').textContent = buildChineseSummary(h, site, sc);
      $('calm-score').textContent = plainCalmLabelZh(sc.calm);
      $('calm-note').textContent = `平稳分 ${sc.calm}/100 · ${plainShelterZh(h.windDir, site.exposureBearing)}`;
      $('vis-score').textContent = vz.desc;
      $('vis-note').textContent = `清澈分 ${sc.vis}/100 · 预计能看清 ${vz.range}`;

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
      $('calm-score').textContent = `${sc.calm}/100`;
      $('calm-note').textContent = `${windShelterLabel(h.windDir, site)} · steepness ${(h.waveSteepness * 100).toFixed(1)}%`;
      $('vis-score').textContent = `${sc.vis}/100`;
      $('vis-note').textContent = `Est. ${sc.visEst.label} (${sc.visEst.band}) · ${h.rainLoadMm.toFixed(1)} mm rain load`;

      const rainBadge = ds.gwrcMeta?.rainAvailable ? 'GWRC Live + IFS' : 'ECMWF IFS';
      const riverSub = pfg
        ? `${pfg.label.split(' ')[0]} ${pfg.latest.toFixed(1)} m³/s (14d pk ${pfg.peak.toFixed(0)})`
        : `24h: ${h.rain24h.toFixed(1)} · 7d: ${h.rain7d.toFixed(1)} mm`;

      $('quick-metrics').innerHTML = `
        <div class="q-metric">
          <span class="q-label">Wind (ECMWF IFS)</span>
          <span class="q-value">${windKt} kt ${bearingToCompass(h.windDir)}</span>
          <span class="q-sub">Gust ${gustKt} kt · exp ${Math.round((h.windExposure ?? 0) * 100)}%</span>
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
  }

  $('compass-slot').innerHTML = renderCompassSvg(site, h, state.lang);
  renderHeroBenchmarks(site, h);
}

function renderHeroBenchmarks(site, h) {
  const wrap = $('benchmark-strip');
  if (!wrap) return;
  const bm = getBenchmarkForHour(state.benchmarks, site.id, h.dateKey, h.localHour);
  if (!bm || (!bm.swellmap && !bm.metservice)) {
    wrap.classList.add('hidden');
    wrap.innerHTML = '';
    return;
  }

  const isZh = state.lang === 'zh';
  const cards = [];

  if (bm.swellmap) {
    const sm = bm.swellmap;
    const col = ratingColor10(sm.rating);
    const band = isZh ? ratingBandZh(sm.rating) : ratingBandEn(sm.rating);
    const metaParts = [`${pad2(sm.hour)}:00`];
    if (sm.windKt !== null) metaParts.push(isZh ? `${sm.windKt}节风` : `${sm.windKt} kt`);
    if (sm.seaM !== null)   metaParts.push(isZh ? `${sm.seaM.toFixed(1)}米浪` : `${sm.seaM.toFixed(1)} m sea`);
    cards.push(`
      <a class="bench-card" href="${escapeHtml(sm.url || site.swellmapUrl || '#')}" target="_blank" rel="noopener noreferrer">
        <div class="bench-left">
          <span class="bench-source">${isZh ? 'SwellMap 船况' : 'SwellMap (ECMWF)'} <span style="color:var(--accent);font-weight:500;">↗</span></span>
          <span class="bench-meta">${escapeHtml(metaParts.join(' · '))}</span>
        </div>
        <div class="bench-right">
          <span class="bench-score" style="color:${col}">${formatRating10(sm.rating)}<span class="bench-scale">/10</span></span>
          <span class="bench-band" style="color:${col}">${escapeHtml(band)}</span>
        </div>
      </a>
    `);
  }

  if (bm.metservice) {
    const ms = bm.metservice;
    const col = ratingColor10(ms.rating);
    const band = isZh ? ratingBandZh(ms.rating) : (ms.label || ratingBandEn(ms.rating));
    const spotNote = ms.isNearest && ms.locationName
      ? (isZh ? `邻近 ${ms.locationName}` : `Nearest: ${ms.locationName}`)
      : (ms.locationName || '');
    const metaParts = [`${pad2(ms.hour)}:00`];
    if (ms.wind) metaParts.push(isZh ? `${ms.wind} 风` : `${ms.wind} kt`);
    if (ms.sea)  metaParts.push(ms.sea);
    if (spotNote && ms.isNearest) metaParts.push(spotNote);
    cards.push(`
      <a class="bench-card" href="${escapeHtml(ms.url || site.metserviceUrl || '#')}" target="_blank" rel="noopener noreferrer">
        <div class="bench-left">
          <span class="bench-source">${isZh ? 'MetService 船况' : 'MetService Boating'} <span style="color:var(--accent);font-weight:500;">↗</span></span>
          <span class="bench-meta">${escapeHtml(metaParts.join(' · '))}</span>
        </div>
        <div class="bench-right">
          <span class="bench-score" style="color:${col}">${formatRating10(ms.rating)}<span class="bench-scale">/10</span></span>
          <span class="bench-band" style="color:${col}">${escapeHtml(band)}</span>
        </div>
      </a>
    `);
  }

  const headLeft = isZh
    ? '第三方船况评分参考（当前所选时段）'
    : 'Compare with SwellMap & MetService (nearest 3h slot)';
  let headRight = '';
  if (bm.generatedAt) {
    const syncTime = new Date(bm.generatedAt).toLocaleTimeString('en-NZ', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Pacific/Auckland',
    });
    headRight = isZh ? `同步于 ${syncTime}` : `Synced ${syncTime} NZ`;
  }

  wrap.innerHTML = `
    <div class="benchmark-head">
      <span>${escapeHtml(headLeft)}</span>
      <span>${escapeHtml(headRight)}</span>
    </div>
    <div class="benchmark-cards">${cards.join('')}</div>
  `;
  wrap.classList.remove('hidden');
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
    grid.innerHTML = `<p class="panel-sub">请选择今天或未来 7 天的时段查看建议。</p>`;
    return;
  }

  const bullets = ds.site.activity === 'fishing'
    ? buildChineseFishingBullets(h, ds.site, h.scores)
    : buildChineseBullets(h, ds.site, h.scores, ds.gwrcMeta);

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
  const isFish = ds.site.activity === 'fishing';

  for (const win of ds.dailyWindows) {
    const bh = win.bestHour;
    const sc = bh.scores;
    const dayScore = isFish && win.windowScore !== undefined ? win.windowScore : sc.overall;
    const vInfo = verdictInfo(dayScore, state.lang, isFish ? 'fishing' : 'diving');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'day-card';
    card.dataset.dateKey = win.dateKey;

    const slotText = win.windowStart === win.windowEnd
      ? `${t('dayPeak')} ${pad2(win.windowStart)}:00`
      : `${t('dayBest')} ${pad2(win.windowStart)}:00–${pad2(win.windowEnd)}:00`;

    const cardWaveM = Math.max(bh.ecmwfWaveHeight ?? 0, bh.mfwamWaveHeight ?? 0, bh.waveHeight ?? 0);
    let detailLine;
    if (isFish) {
      detailLine = isZh
        ? `${plainWindStrengthZh(bh.windSpeedKt)} · ${cardWaveM.toFixed(1)}米 · ${(bh.currentSpeedKt ?? 0).toFixed(1)}节流`
        : `${Math.round(bh.windSpeedKt ?? 0)}kt ${bearingToCompass(bh.windDir)} · ${cardWaveM.toFixed(1)}m · ${(bh.currentSpeedKt ?? 0).toFixed(1)}kt`;
    } else {
      detailLine = isZh
        ? `${plainWindStrengthZh(bh.windSpeedKt)} · ${cardWaveM.toFixed(1)}米 · ${plainVisLabelZh(sc.vis).compact}`
        : `${Math.round(bh.windSpeedKt ?? 0)}kt ${bearingToCompass(bh.windDir)} · ${cardWaveM.toFixed(1)}m · ${sc.visEst.label}`;
    }

    const leftLbl = isFish ? t('dayBoat') : t('dayCalm');
    const rightLbl = isFish ? t('dayFish') : t('dayVis');

    const dayBm = getBenchmarkForDay(state.benchmarks, ds.site.id, win.dateKey, isFish ? 'fishing' : 'diving');
    let benchRowHtml = '';
    if (dayBm && (dayBm.swellmap || dayBm.metservice)) {
      const smHtml = dayBm.swellmap
        ? `<span class="bench-chip" title="SwellMap best daylight rating (1–10)">SM <strong style="color:${ratingColor10(dayBm.swellmap.rating)}">${formatRating10(dayBm.swellmap.rating)}</strong></span>`
        : `<span class="bench-chip">SM —</span>`;
      const msHtml = dayBm.metservice
        ? `<span class="bench-chip" title="MetService Boating best daylight rating (1–10)">MS <strong style="color:${ratingColor10(dayBm.metservice.rating)}">${formatRating10(dayBm.metservice.rating)}/10</strong></span>`
        : `<span class="bench-chip">MS —</span>`;
      benchRowHtml = `<div class="day-bench">${smHtml}${msHtml}</div>`;
    }

    card.innerHTML = `
      <div class="day-card-top">
        <span class="day-name">${formatDayLabel(win.dateKey, state.lang)}</span>
        <span class="day-verdict" style="color:${vInfo.color}">${isZh ? `${vInfo.short} ${dayScore}` : dayScore}</span>
      </div>
      <div class="day-slot">${slotText}</div>
      <div class="day-bars">
        <span class="mini-stat">${leftLbl} ${sc.calm}</span>
        <span class="mini-stat">${rightLbl} ${sc.vis}</span>
      </div>
      <div class="day-detail">${detailLine}</div>
      ${benchRowHtml}
    `;
    card.addEventListener('click', () => {
      state.selectedIdx = win.bestIdx;
      if (state.scheduleStep !== '1h') {
        state.scheduleStep = '1h';
        document.querySelectorAll('.chart-tab[data-step]').forEach(b => {
          const active = b.dataset.step === '1h';
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
      }
      chart.setSelectedIndex(win.bestIdx);
      renderHero();
      renderDaySchedule();
      renderPlainChecklist();
      renderInspector();
      highlightActiveDayCard();
      $('day-schedule-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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

/* ─── Selected-Day 3-Hourly / Hourly Schedule ────────────────────────────── */
function renderDaySchedule() {
  const panel = $('day-schedule-panel');
  const strip = $('schedule-strip');
  const ds = state.scoredDataset;
  if (!panel || !strip || !ds) return;

  const activeHour = ds.scoredHours[state.selectedIdx] || ds.scoredHours[ds.nowIdx];
  if (!activeHour || !activeHour.scores) {
    panel.classList.add('hidden');
    return;
  }

  const targetDate = activeHour.dateKey;
  const isZh = state.lang === 'zh';
  const isFish = ds.site.activity === 'fishing';
  const isHourly = state.scheduleStep === '1h';

  $('schedule-heading').textContent = `${t('scheduleHeading')} — ${formatShortDate(targetDate, state.lang)}`;
  strip.classList.toggle('is-hourly', isHourly);

  // Collect slots for the selected day
  const slots = [];
  ds.scoredHours.forEach((h, idx) => {
    if (!h.scores || h.dateKey !== targetDate) return;
    if (isHourly) {
      if (h.localHour >= 5 && h.localHour <= 20) slots.push({ h, idx });
    } else {
      if ([6, 9, 12, 15, 18, 21].includes(h.localHour)) slots.push({ h, idx });
    }
  });

  if (slots.length === 0) {
    panel.classList.add('hidden');
    return;
  }

  panel.classList.remove('hidden');
  strip.innerHTML = '';

  const activeLocalHour = activeHour.localHour;
  // In 3h mode, highlight the slot closest to the currently selected hour
  let closestSlotIdx = slots[0].idx;
  let closestGap = Infinity;
  for (const s of slots) {
    const gap = Math.abs(s.h.localHour - activeLocalHour);
    if (gap < closestGap) {
      closestGap = gap;
      closestSlotIdx = s.idx;
    }
  }

  for (const { h, idx } of slots) {
    const sc = h.scores;
    const vInfo = verdictInfo(sc.overall, state.lang, isFish ? 'fishing' : 'diving');
    const isSelected = isHourly ? idx === state.selectedIdx : idx === closestSlotIdx;
    const isNow = idx === ds.nowIdx;

    const windKt = Math.round(h.windSpeedKt ?? 0);
    const gustKt = Math.round(h.windGustKt ?? windKt);
    const waveM = Math.max(h.ecmwfWaveHeight ?? 0, h.mfwamWaveHeight ?? 0, h.waveHeight ?? 0);
    const curKt = h.currentSpeedKt ?? 0;

    // Exact match on 3h cadence; ±1h nearest in hourly view (prefixed with ~ if adjacent)
    const bm = getBenchmarkForHour(state.benchmarks, ds.site.id, h.dateKey, h.localHour, isHourly ? 1 : 0);
    let benchHtml = '';
    if (bm && (bm.swellmap || bm.metservice)) {
      const smPrefix = bm.swellmap && bm.swellmap.hour !== h.localHour ? '~' : '';
      const msPrefix = bm.metservice && bm.metservice.hour !== h.localHour ? '~' : '';
      const smHtml = bm.swellmap
        ? `<span class="bench-chip">SM <strong style="color:${ratingColor10(bm.swellmap.rating)}">${smPrefix}${formatRating10(bm.swellmap.rating)}</strong></span>`
        : `<span class="bench-chip">SM —</span>`;
      const msHtml = bm.metservice
        ? `<span class="bench-chip">MS <strong style="color:${ratingColor10(bm.metservice.rating)}">${msPrefix}${formatRating10(bm.metservice.rating)}/10</strong></span>`
        : `<span class="bench-chip">MS —</span>`;
      benchHtml = `<div class="slot-benchmarks">${smHtml}${msHtml}</div>`;
    } else if (state.benchmarks?.sites?.[ds.site.id]) {
      benchHtml = `<div class="slot-benchmarks"><span class="bench-chip">SM —</span><span class="bench-chip">MS —</span></div>`;
    }

    let condLine;
    if (isFish) {
      condLine = isZh
        ? `${compassLabel(h.windDir, 'zh')}风 ${windKt}节 · ${waveM.toFixed(1)}米浪<br>水流 ${curKt.toFixed(1)}节 · ${plainTideZh(h.tideState)}`
        : `${windKt}g${gustKt}kt ${bearingToCompass(h.windDir)} · ${waveM.toFixed(1)}m sea<br>${curKt.toFixed(1)}kt · ${plainTideEn(h.tideState)}`;
    } else {
      condLine = isZh
        ? `${compassLabel(h.windDir, 'zh')}风 ${windKt}节 · ${waveM.toFixed(1)}米浪<br>能见度 ${plainVisLabelZh(sc.vis).compact}`
        : `${windKt}kt ${bearingToCompass(h.windDir)} · ${waveM.toFixed(1)}m<br>Calm ${sc.calm} · Vis ${sc.visEst.band}`;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-card${isSelected ? ' active' : ''}`;
    btn.innerHTML = `
      <div class="slot-top">
        <span class="slot-time">${pad2(h.localHour)}:00</span>
        ${isNow ? `<span class="slot-now-tag">${escapeHtml(t('nowTag'))}</span>` : ''}
      </div>
      <div class="slot-main-score">
        <span class="slot-score-num" style="color:${vInfo.color}">${sc.overall}</span>
        <span class="slot-score-lbl" style="color:${vInfo.color}">${escapeHtml(vInfo.short)}</span>
      </div>
      <div class="slot-conds">${condLine}</div>
      ${benchHtml}
    `;
    btn.addEventListener('click', () => {
      state.selectedIdx = idx;
      chart.setSelectedIndex(idx);
      renderHero();
      renderDaySchedule();
      renderPlainChecklist();
      renderInspector();
      highlightActiveDayCard();
    });
    strip.appendChild(btn);
  }
}

/* ─── Chart Legend & Mode Switching ──────────────────────────────────────── */
function renderChartLegend() {
  const legends = getChartLegends(state.lang, state.mode);
  const items = legends[state.chartMode] || [];
  $('chart-legend').innerHTML = items.map(it =>
    `<span class="legend-item"><span class="swatch" style="background:${it.color}"></span>${it.label}</span>`
  ).join('');

  if (state.lang === 'zh') {
    $('chart-hint-left').textContent = state.chartMode === 'rain'
      ? '过去 14 天为当地雨量与河流水位站实测，未来 7 天为天气预报。'
      : state.chartMode === 'tide'
        ? '蓝线为潮汐高低变化，橙虚线为大气压（快速下降通常意味着冷锋和变天）。'
        : '深色区域表示夜间（20:00–06:00），点击图表任意位置可查看当时海况。';
    $('chart-hint-right').textContent = '';
    return;
  }

  $('chart-hint-left').textContent = state.chartMode === 'rain'
    ? 'Past 14d uses live GWRC tipping-bucket rain & river flow gauges; future 7d continues seamlessly with ECMWF IFS 9 km.'
    : state.chartMode === 'tide'
      ? 'Sea level (Mercator tide+surge) alongside ECMWF IFS 9 km barometric pressure.'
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
  const isFish = site.activity === 'fishing';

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

  let extraRows = '';
  if (isFish) {
    extraRows = `
      <tr>
        <td>Tide &amp; Sea Level</td>
        <td><span class="model-tag">Mercator 9 km</span></td>
        <td class="mono">${h.seaLevelM !== null ? `${h.seaLevelM >= 0 ? '+' : ''}${h.seaLevelM.toFixed(2)} m` : '—'} · ${plainTideEn(h.tideState)} (${h.tideRateMPerHr >= 0 ? '+' : ''}${(h.tideRateMPerHr ?? 0).toFixed(2)} m/h)</td>
      </tr>
      <tr>
        <td>Barometer &amp; Rain</td>
        <td><span class="model-tag">ECMWF IFS 9 km</span></td>
        <td class="mono">${h.pressureHpa !== null ? `${h.pressureHpa.toFixed(1)} hPa` : '—'} (${(h.pressureTrend6h ?? 0) >= 0 ? '+' : ''}${h.pressureTrend6h ?? 0} /6h) · Rain ${(h.siteRainMm ?? 0).toFixed(1)} mm/h</td>
      </tr>
    `;
  } else {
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
    extraRows = `
      <tr>
        <td>Rain Gauges (14d)</td>
        <td><span class="model-tag">${okRainGauges.length > 0 ? 'GWRC Hilltop Live' : 'ECMWF IFS 9 km'}</span></td>
        <td><span class="mono">${h.rainLoadMm.toFixed(1)} mm</span> load · <span class="panel-sub">${escapeHtml(gwrcRainText)}</span></td>
      </tr>
      ${gwrcFlowRow}
    `;
  }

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
    ${extraRows}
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
    label: 'Wind Limit',
    min: 8, max: 24, step: 1,
    fmt: v => `${v} kt`,
    help: 'Wind speed where surface chop becomes uncomfortable.',
  },
  {
    key: 'maxComfortSwellM',
    label: 'Swell Limit',
    min: 0.8, max: 2.8, step: 0.1,
    fmt: v => `${v.toFixed(1)} m`,
    help: 'Exposed swell height where surge/seas get too big.',
  },
  {
    key: 'runoffHalfLifeScale',
    label: 'Rain Clearing Time',
    min: 0.5, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'Diving only: scales site runoff half-life (>100% = silt lingers).',
  },
  {
    key: 'rainSensitivityScale',
    label: 'Rain Tolerance',
    min: 0.5, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'Diving only: higher = catchment needs more rain to drop visibility.',
  },
  {
    key: 'swellStirWeight',
    label: '72h Swell Stir Weight',
    min: 0.2, max: 1.8, step: 0.1,
    fmt: v => `${Math.round(v * 100)}%`,
    help: 'Diving only: how strongly past 72h swell resuspends seabed silt.',
  },
  {
    key: 'calmVsVisBias',
    label: 'Calm / Vis Weight',
    min: 0.25, max: 0.75, step: 0.05,
    fmt: v => `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}%`,
    help: 'Diving only: trade-off between flat water vs clear visibility.',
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
$('lang-en-btn').addEventListener('click', () => {
  state.lang = 'en';
  applyModeAndLanguage({ syncUrl: true });
});
$('lang-zh-btn').addEventListener('click', () => {
  state.lang = 'zh';
  applyModeAndLanguage({ syncUrl: true });
});

$('mode-diving-btn').addEventListener('click', () => {
  if (state.mode === 'diving') return;
  state.mode = 'diving';
  applyModeAndLanguage({ syncUrl: true, reloadSite: true });
});
$('mode-fishing-btn').addEventListener('click', () => {
  if (state.mode === 'fishing') return;
  state.mode = 'fishing';
  applyModeAndLanguage({ syncUrl: true, reloadSite: true });
});

$('toggle-details-btn').addEventListener('click', () => {
  state.showTechnicalInZh = !state.showTechnicalInZh;
  applyModeAndLanguage();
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
  renderDaySchedule();
  renderPlainChecklist();
  renderInspector();
  highlightActiveDayCard();
});

document.querySelectorAll('.chart-tab[data-step]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chart-tab[data-step]').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    state.scheduleStep = btn.dataset.step;
    renderDaySchedule();
  });
});

document.querySelectorAll('.chart-tab[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.chart-tab[data-mode]').forEach(b => {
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

// Custom site modal (saves into whichever mode is currently active!)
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
  const isFish = state.mode === 'fishing';
  const site = {
    id,
    activity: state.mode,
    name,
    region: state.lang === 'zh' ? (isFish ? '自定义钓点' : '自定义潜点') : (isFish ? 'Custom Fishing Mark' : 'Custom Dive Site'),
    custom: true,
    siteLat,
    siteLon,
    marineLat: siteLat,
    marineLon: siteLon,
    exposureBearing,
    exposureHalfAngle: isFish ? 110 : 62,
    minSwellDiffraction: isFish ? 0.55 : 0.24,
    minWindShelter: isFish ? 0.55 : 0.28,
    maxFishingCurrentKt: 1.7,
    runoffHalfLifeHours,
    swellStirHalfLifeHours: 24,
    rainSensitivityMm: 35,
    catchments: isFish ? [] : [{ name: `${name} Catchment`, lat: catchLat, lon: catchLon, weight: 1.0 }],
    notes: `Custom ${state.mode} spot facing ${exposureBearing}° (${bearingToCompass(exposureBearing)}).`,
    swellmapUrl: `https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=${siteLon}&lat=${siteLat}&dataset=ECMWF`,
  };
  saveCustomSite(site);
  state.sites = getSitesForMode(state.mode);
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
applyModeAndLanguage({ reloadSite: true });
loadBeaconHillWebcams($('gw-cam-grid'), $('gw-cam-fallback'), openLightbox);
refreshToraWebcam($('tora-cam-img'), $('tora-cam-error'));
