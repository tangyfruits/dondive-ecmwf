/**
 * Greater Wellington Regional Council (GWRC) Hilltop Environmental Data Client.
 *
 * Queries https://hilltop.gw.govt.nz/Data.hts directly from the browser
 * (CORS Access-Control-Allow-Origin: *), using %20 encoding and server-side
 * 1-hour aggregation over P14D (~15 KB per gauge).
 *
 * Fetches gently (max 2 concurrent requests + 1 retry) so GWRC's IIS server
 * doesn't drop bursts, and gracefully falls back to ./data/gwrc-latest.json
 * if Hilltop is temporarily slow or unreachable.
 */

const HILLTOP_BASE = 'https://hilltop.gw.govt.nz/Data.hts';
const SNAPSHOT_URL = './data/gwrc-latest.json';
const CACHE_TTL_MS = 10 * 60 * 1000;

const gaugeCache = new Map();
let snapshotPromise = null;

function buildHilltopUrl(params) {
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${HILLTOP_BASE}?${qs}`;
}

async function loadSnapshot() {
  if (!snapshotPromise) {
    snapshotPromise = fetch(SNAPSHOT_URL, { signal: AbortSignal.timeout(5_000) })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return snapshotPromise;
}

function hydrateFromEntries(siteName, measurement, units, entriesMap, source, url) {
  let latest = null, latestTime = null, peak = null, peakTime = null, sum = 0;
  for (const [hourKey, val] of entriesMap.entries()) {
    latest = val;
    latestTime = hourKey;
    sum += val;
    if (peak === null || val > peak) {
      peak = val;
      peakTime = hourKey;
    }
  }
  let isLive = false;
  if (latestTime) {
    const ageDays = Math.abs(Date.now() - new Date(`${latestTime}:00+13:00`).getTime()) / 86_400_000;
    isLive = ageDays < 30;
  }
  return {
    site: siteName,
    measurement,
    units,
    source,
    byHour: isLive ? entriesMap : new Map(),
    latest: isLive ? latest : null,
    latestTime: isLive ? latestTime : null,
    peak: isLive ? peak : null,
    peakTime: isLive ? peakTime : null,
    sum: isLive ? +sum.toFixed(1) : 0,
    points: isLive ? entriesMap.size : 0,
    ok: isLive && entriesMap.size > 0,
    url,
  };
}

async function fetchLiveOnce(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xmlText = await res.text();
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const errNode = doc.querySelector('Error');
  if (errNode) throw new Error(errNode.textContent || 'Hilltop error');
  const units = doc.querySelector('ItemInfo > Units')?.textContent?.trim() || '';
  const entries = [...doc.querySelectorAll('Data > E')];
  const byHour = new Map();
  for (const el of entries) {
    const tRaw = el.querySelector('T')?.textContent?.trim();
    const vRaw = el.querySelector('I1')?.textContent?.trim();
    if (!tRaw || vRaw === undefined || vRaw === '') continue;
    const val = parseFloat(vRaw);
    if (!Number.isFinite(val)) continue;
    byHour.set(`${tRaw.slice(0, 13)}:00`, val);
  }
  return { units, byHour };
}

async function fetchSingleGauge(siteName, measurement, method, { forceRefresh = false } = {}) {
  const cacheKey = `${siteName}|${measurement}|${method}`;
  const cached = gaugeCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.result;
  }

  const url = buildHilltopUrl({
    Service: 'Hilltop',
    Request: 'GetData',
    Site: siteName,
    Measurement: measurement,
    TimeInterval: 'P14D',
    Method: method,
    Interval: '1 hour',
  });

  // Try live GWRC Hilltop (with 1 gentle retry on transient timeout)
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { units, byHour } = await fetchLiveOnce(url, attempt === 0 ? 12_000 : 16_000);
      const result = hydrateFromEntries(siteName, measurement, units, byHour, 'live', url);
      if (result.ok) {
        gaugeCache.set(cacheKey, { fetchedAt: Date.now(), result });
        return result;
      }
      break;
    } catch (err) {
      lastError = err.message;
    }
  }

  // Fallback to same-origin GWRC snapshot if Hilltop was slow or blocked
  const snap = await loadSnapshot();
  const snapKey = `${siteName}|${measurement}`;
  const snapEntry = snap?.gauges?.[snapKey];
  if (snapEntry && Array.isArray(snapEntry.series) && snapEntry.series.length > 0) {
    const byHour = new Map(snapEntry.series);
    const result = hydrateFromEntries(siteName, measurement, snapEntry.units || '', byHour, 'snapshot', url);
    result.snapshotUpdatedAt = snap.generatedAt || null;
    if (result.ok) {
      gaugeCache.set(cacheKey, { fetchedAt: Date.now(), result });
      return result;
    }
  }

  return {
    site: siteName,
    measurement,
    units: '',
    source: 'unavailable',
    byHour: new Map(),
    latest: null,
    latestTime: null,
    peak: null,
    peakTime: null,
    sum: 0,
    points: 0,
    ok: false,
    error: lastError || 'Unavailable',
    url,
  };
}

/** Run async tasks with bounded concurrency so we never overwhelm GWRC IIS */
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Fetch all configured GWRC rain & river-flow gauges for a dive site (max 2 concurrent).
 */
export async function fetchGwrcForSite(site, { forceRefresh = false } = {}) {
  const rainDefs = site.gwrcRainGauges || [];
  const flowDefs = site.gwrcFlowGauges || [];

  if (rainDefs.length === 0 && flowDefs.length === 0) {
    return {
      available: false, rainAvailable: false, flowAvailable: false,
      rainGauges: [], flowGauges: [], sourceMode: 'none',
    };
  }

  const jobs = [
    ...rainDefs.map(g => ({ kind: 'rain', def: g, measurement: 'Rainfall', method: 'Total' })),
    ...flowDefs.map(g => ({ kind: 'flow', def: g, measurement: 'Flow', method: 'Average' })),
  ];

  const settled = await mapWithConcurrency(jobs, 2, async job => ({
    kind: job.kind,
    data: {
      ...job.def,
      ...(await fetchSingleGauge(job.def.site, job.measurement, job.method, { forceRefresh })),
    },
  }));

  const rainResults = settled.filter(s => s.kind === 'rain').map(s => s.data);
  const flowResults = settled.filter(s => s.kind === 'flow').map(s => s.data);
  const okRain = rainResults.filter(r => r.ok);
  const okFlow = flowResults.filter(r => r.ok);
  const allOk = [...okRain, ...okFlow];
  const anyLive = allOk.some(r => r.source === 'live');
  const sourceMode = allOk.length === 0 ? 'unavailable' : anyLive ? 'live' : 'snapshot';

  return {
    available: allOk.length > 0,
    rainAvailable: okRain.length > 0,
    flowAvailable: okFlow.length > 0,
    sourceMode,
    rainGauges: rainResults,
    flowGauges: flowResults,
  };
}
