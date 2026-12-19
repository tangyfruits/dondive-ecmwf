/**
 * Main application controller for DonDive ECMWF.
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

const $ = id => document.getElementById(id);

const state = {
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
    renderInspector();
    highlightActiveDayCard();
  },
});

const LEGENDS = {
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
};

/* ─── Site Tabs ──────────────────────────────────────────────────────────── */
function renderSiteTabs() {
  const container = $('site-tabs');
  container.innerHTML = '';

  for (const site of state.sites) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `site-tab${site.id === state.activeSiteId ? ' active' : ''}`;
    btn.innerHTML = `
      <span>${escapeHtml(site.name)}</span>
      <span class="site-tab-bearing">Faces ${bearingToCompass(site.exposureBearing)}</span>
    `;
    btn.addEventListener('click', () => selectSite(site.id));
    container.appendChild(btn);
  }

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'site-tab site-tab-add';
  addBtn.id = 'open-custom-site-btn';
  addBtn.textContent = '+ Custom Site';
  addBtn.addEventListener('click', () => $('custom-site-modal').classList.remove('hidden'));
  container.appendChild(addBtn);
}

function getActiveSite() {
  return state.sites.find(s => s.id === state.activeSiteId) || state.sites[0];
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
    const updatedStr = new Date().toLocaleTimeString('en-NZ', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Pacific/Auckland',
    });
    const gm = state.rawDataset.gwrcMeta;
    const gwrcTag = gm?.available
      ? (gm.sourceMode === 'live' ? 'GWRC Live + ECMWF 9 km' : 'GWRC Snapshot + ECMWF 9 km')
      : 'ECMWF 9 km';
    $('last-updated').textContent = `Updated ${updatedStr} NZ · ${gwrcTag}`;
  } catch (err) {
    $('hero-loading').classList.add('hidden');
    const eb = $('error-banner');
    eb.textContent = `Could not load ECMWF/Marine forecast: ${err.message}`;
    eb.classList.remove('hidden');
  } finally {
    $('refresh-btn').classList.remove('spinning');
  }
}

function recomputeAndRender({ resetSelection = false } = {}) {
  if (!state.rawDataset) return;
  state.scoredDataset = scoreDataset(state.rawDataset, state.tuning);

  if (resetSelection) {
    // Default to "Now" if daytime, or today's best daylight window if nighttime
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

  renderHero();
  renderDailyWindows();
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

  const isNow = state.selectedIdx === ds.nowIdx;
  const timeTag = `${formatShortDate(h.dateKey)} · ${h.time.slice(11, 16)} ${ds.timezoneAbbr}`;
  $('hero-eyebrow').innerHTML = `
    <span>${escapeHtml(site.region)}</span>
    <span>·</span>
    <span>${isNow ? 'Current Hour' : 'Selected Hour'}: <strong>${timeTag}</strong></span>
    ${site.custom ? `<button type="button" class="btn" id="delete-custom-site-btn" style="padding:0.15rem 0.5rem;font-size:0.72rem;">Remove</button>` : ''}
  `;

  if (site.custom) {
    $('delete-custom-site-btn')?.addEventListener('click', () => {
      deleteCustomSite(site.id);
      state.sites = getAllSites();
      selectSite(state.sites[0].id);
    });
  }

  $('hero-site-title').textContent = site.name;

  if (!h.scores) {
    // User clicked an older historical rain-only hour (days -14..-4)
    $('hero-summary').textContent =
      `Historical catchment rain record (${h.catchmentRainMm.toFixed(1)} mm/h; 72h sum ${h.rain72h.toFixed(1)} mm; decayed runoff load ${h.rainLoadMm.toFixed(1)} mm). Marine wave/current archive starts 72h before now.`;
    $('overall-score').textContent = '—';
    $('overall-score').style.color = 'var(--text-muted)';
    $('overall-rating').textContent = 'Rain History';
    $('overall-rating').style.color = 'var(--text-muted)';
    $('calm-score').textContent = '—';
    $('calm-fill').style.width = '0%';
    $('calm-note').textContent = 'Historical atmospheric only';
    $('vis-score').textContent = '—';
    $('vis-fill').style.width = '0%';
    $('vis-note').textContent = `Decayed rain load: ${h.rainLoadMm.toFixed(1)} mm`;
    $('quick-metrics').innerHTML = `
      <div class="q-metric"><span class="q-label">Wind (IFS 9 km)</span><span class="q-value">${Math.round(h.windSpeedKt ?? 0)} kt ${bearingToCompass(h.windDir)}</span><span class="q-sub">Gusts ${Math.round(h.windGustKt ?? 0)} kt</span></div>
      <div class="q-metric"><span class="q-label">Catchment Rain</span><span class="q-value">${h.catchmentRainMm.toFixed(1)} mm/h</span><span class="q-sub">Weighted inland</span></div>
      <div class="q-metric"><span class="q-label">72h Rain Sum</span><span class="q-value">${h.rain72h.toFixed(1)} mm</span><span class="q-sub">7d sum: ${h.rain7d.toFixed(1)} mm</span></div>
      <div class="q-metric"><span class="q-label">Runoff Load</span><span class="q-value">${h.rainLoadMm.toFixed(1)} mm</span><span class="q-sub">Half-life ${site.runoffHalfLifeHours}h</span></div>
    `;
    $('compass-slot').innerHTML = renderCompassSvg(site, h);
    $('compass-caption').textContent = `Faces ${site.exposureBearing}° (${bearingToCompass(site.exposureBearing)}) · ±${site.exposureHalfAngle}° exposed`;
    return;
  }

  const sc = h.scores;
  $('hero-summary').textContent = sc.summary;

  $('overall-score').textContent = sc.overall;
  $('overall-score').style.color = sc.rating.color;
  $('overall-rating').textContent = sc.rating.label;
  $('overall-rating').style.color = sc.rating.color;

  $('calm-score').textContent = `${sc.calm}/100`;
  $('calm-fill').style.width = `${sc.calm}%`;
  $('calm-fill').style.background = meterColor(sc.calm);
  $('calm-note').textContent = `${windShelterLabel(h.windDir, site)} · steepness ${(h.waveSteepness * 100).toFixed(1)}%`;

  $('vis-score').textContent = `${sc.vis}/100`;
  $('vis-fill').style.width = `${sc.vis}%`;
  $('vis-fill').style.background = meterColor(sc.vis);
  $('vis-note').textContent = `Est. ${sc.visEst.label} (${sc.visEst.band}) · ${h.rainLoadMm.toFixed(1)} mm rain load`;

  const pfg = ds.gwrcMeta?.primaryFlowGauge;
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

  $('compass-slot').innerHTML = renderCompassSvg(site, h);
  $('compass-caption').textContent =
    `Faces ${site.exposureBearing}° (${bearingToCompass(site.exposureBearing)}) · ±${site.exposureHalfAngle}° exposed`;
}

function meterColor(val) {
  if (val >= 80) return 'var(--rating-epic)';
  if (val >= 65) return 'var(--rating-good)';
  if (val >= 45) return 'var(--rating-marginal)';
  return 'var(--rating-poor)';
}

/* ─── Daily Best Daylight Windows Strip ──────────────────────────────────── */
function renderDailyWindows() {
  const strip = $('windows-strip');
  strip.innerHTML = '';
  const ds = state.scoredDataset;
  if (!ds) return;

  for (const win of ds.dailyWindows) {
    const bh = win.bestHour;
    const sc = bh.scores;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'day-card';
    card.dataset.dateKey = win.dateKey;
    const slotText = win.windowStart === win.windowEnd
      ? `Peak ${pad2(win.windowStart)}:00`
      : `Best ${pad2(win.windowStart)}:00–${pad2(win.windowEnd)}:00`;

    card.innerHTML = `
      <div class="day-card-top">
        <span class="day-name">${formatDayLabel(win.dateKey)}</span>
        <span class="day-score" style="color:${sc.rating.color}">${sc.overall}</span>
      </div>
      <div class="day-slot">${slotText}</div>
      <div class="day-bars">
        <span class="mini-stat">Calm ${sc.calm}</span>
        <span class="mini-stat">Vis ${sc.vis}</span>
      </div>
      <div class="day-detail">${Math.round(bh.windSpeedKt ?? 0)}kt ${bearingToCompass(bh.windDir)} · ${(bh.waveHeight ?? 0).toFixed(1)}m · ${sc.visEst.label}</div>
    `;
    card.addEventListener('click', () => {
      state.selectedIdx = win.bestIdx;
      chart.setSelectedIndex(win.bestIdx);
      renderHero();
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
  const items = LEGENDS[state.chartMode] || [];
  $('chart-legend').innerHTML = items.map(it =>
    `<span class="legend-item"><span class="swatch" style="background:${it.color}"></span>${it.label}</span>`
  ).join('');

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

/* ─── Hour Physics Breakdown & Provenance ────────────────────────────────── */
function renderInspector() {
  const ds = state.scoredDataset;
  if (!ds) return;
  const h = ds.scoredHours[state.selectedIdx] || ds.scoredHours[ds.nowIdx];
  const site = ds.site;

  $('breakdown-time').textContent = `${formatShortDate(h.dateKey)} at ${h.time.slice(11, 16)} ${ds.timezoneAbbr}`;
  $('site-notes').textContent = site.notes || '';

  const factorList = $('factor-list');
  if (!h.scores) {
    factorList.innerHTML = `<p class="panel-sub">Select a point within the last 72h or next 7 days to view full wave, current, and chop deductions.</p>`;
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
    region: 'Custom Dive Site',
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
  if (e.currentTarget.src) openLightbox(e.currentTarget.src, 'Tora–Martinborough Live');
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
selectSite(state.activeSiteId);
loadBeaconHillWebcams($('gw-cam-grid'), $('gw-cam-fallback'), openLightbox);
refreshToraWebcam($('tora-cam-img'), $('tora-cam-error'));
