/**
 * Unified ECMWF + Marine + GWRC Live Gauges data client for DonDive.
 *
 * Data provenance:
 * 1. GWRC Hilltop Live Gauges (past 14 days ground truth — direct CORS):
 *    - Physical tipping-bucket rain gauges (Kaitoke, Shandon, Wainuiomata, Te Papa, Awhea, Karori)
 *    - Physical river-flow gauges in m³/s (Hutt River at Taita Gorge, Wainuiomata at Leonard Wood Park)
 * 2. Atmospheric (wind, gusts, forecast rain, temperature, pressure):
 *    ECMWF IFS HRES 9 km via https://api.open-meteo.com/v1/forecast?models=ecmwf_ifs
 *    - Seamlessly continues catchment rain into the 7-day forecast beyond the latest GWRC reading,
 *      and stays available alongside GWRC so you can compare model vs physical gauge rain.
 * 3. Marine waves, spectral partition & ocean currents:
 *    https://marine-api.open-meteo.com/v1/marine?models=ecmwf_wam,meteofrance_wave,meteofrance_currents&cell_selection=sea
 */

import { fetchGwrcForSite } from './gwrc.js';

const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast';
const MARINE_BASE   = 'https://marine-api.open-meteo.com/v1/marine';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const memoryCache = new Map();

const KMH_TO_KT = 1 / 1.852;

function toNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

async function fetchAtmosphericBatch(site) {
  const hourlyFields = [
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m',
    'precipitation',
    'rain',
    'temperature_2m',
    'cloud_cover',
    'surface_pressure',
  ].join(',');

  // 1. Over-water coastal wind, gusts, pressure & weather (cell_selection=sea)
  // Prevents coastal hills from applying land surface friction that cuts 10 m
  // sustained winds in half at Pencarrow, Makara, Taputeranga, Hunter Bank, etc.
  const siteParams = new URLSearchParams({
    latitude: (site.marineLat ?? site.siteLat).toFixed(4),
    longitude: (site.marineLon ?? site.siteLon).toFixed(4),
    cell_selection: 'sea',
    models: 'ecmwf_ifs',
    hourly: hourlyFields,
    wind_speed_unit: 'kn',
    past_days: '14',
    forecast_days: '7',
    timezone: 'Pacific/Auckland',
  });
  const siteUrl = `${FORECAST_BASE}?${siteParams.toString()}`;

  // 2. Inland watershed rainfall (default land cell selection for mountains/valleys)
  const catchments = site.catchments || [];
  let catchmentPromise = Promise.resolve([]);
  if (catchments.length > 0) {
    const catchParams = new URLSearchParams({
      latitude: catchments.map(c => c.lat.toFixed(4)).join(','),
      longitude: catchments.map(c => c.lon.toFixed(4)).join(','),
      models: 'ecmwf_ifs',
      hourly: 'precipitation,rain',
      past_days: '14',
      forecast_days: '7',
      timezone: 'Pacific/Auckland',
    });
    const catchUrl = `${FORECAST_BASE}?${catchParams.toString()}`;
    catchmentPromise = fetch(catchUrl, { signal: AbortSignal.timeout(15_000) })
      .then(async res => {
        if (!res.ok) throw new Error(`ECMWF catchment rain failed (HTTP ${res.status})`);
        const raw = await res.json();
        return Array.isArray(raw) ? raw : [raw];
      });
  }

  const [siteRes, catchmentWeathers] = await Promise.all([
    fetch(siteUrl, { signal: AbortSignal.timeout(15_000) }),
    catchmentPromise,
  ]);
  if (!siteRes.ok) {
    throw new Error(`ECMWF IFS request failed (HTTP ${siteRes.status})`);
  }
  const siteWeather = await siteRes.json();
  return {
    siteWeather,
    catchmentWeathers,
    url: siteUrl,
  };
}

async function fetchMarineData(site) {
  const params = new URLSearchParams({
    latitude: site.marineLat.toFixed(4),
    longitude: site.marineLon.toFixed(4),
    cell_selection: 'sea',
    models: 'ecmwf_wam,meteofrance_wave,meteofrance_currents',
    hourly: [
      'wave_height',
      'wave_period',
      'wave_direction',
      'wind_wave_height',
      'wind_wave_period',
      'wind_wave_direction',
      'swell_wave_height',
      'swell_wave_period',
      'swell_wave_direction',
      'secondary_swell_wave_height',
      'secondary_swell_wave_period',
      'secondary_swell_wave_direction',
      'ocean_current_velocity',
      'ocean_current_direction',
      'sea_surface_temperature',
      'sea_level_height_msl',
    ].join(','),
    past_days: '3',
    forecast_days: '7',
    timezone: 'Pacific/Auckland',
  });

  const url = `${MARINE_BASE}?${params.toString()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`Marine API request failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  return { marine: data, url };
}

/**
 * Merge GWRC live gauges (past 14d), ECMWF IFS 9 km (past 14d + 7d forecast),
 * and Marine WAM/MFWAM/Mercator (past 3d + 7d forecast) into one hourly timeline.
 */
export async function fetchSiteDataset(site, { forceRefresh = false } = {}) {
  const cacheKey = `${site.id}:${site.siteLat},${site.siteLon}:${site.marineLat},${site.marineLon}`;
  const cached = memoryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.dataset;
  }

  const [{ siteWeather, catchmentWeathers, url: atmosUrl }, { marine, url: marineUrl }, gwrc] =
    await Promise.all([
      fetchAtmosphericBatch(site),
      fetchMarineData(site),
      fetchGwrcForSite(site, { forceRefresh }),
    ]);

  // Index marine arrays by ISO timestamp
  const mh = marine.hourly || {};
  const marineByTime = new Map();
  const mTimes = mh.time || [];
  for (let i = 0; i < mTimes.length; i++) {
    const curKmh = toNum(mh.ocean_current_velocity_meteofrance_currents?.[i]);
    marineByTime.set(mTimes[i], {
      ecmwfWaveHeight:      toNum(mh.wave_height_ecmwf_wam?.[i]),
      ecmwfWavePeriod:      toNum(mh.wave_period_ecmwf_wam?.[i]),
      ecmwfWaveDir:         toNum(mh.wave_direction_ecmwf_wam?.[i]),
      mfwamWaveHeight:      toNum(mh.wave_height_meteofrance_wave?.[i]),
      mfwamWavePeriod:      toNum(mh.wave_period_meteofrance_wave?.[i]),
      mfwamWaveDir:         toNum(mh.wave_direction_meteofrance_wave?.[i]),
      windWaveHeight:       toNum(mh.wind_wave_height_meteofrance_wave?.[i]),
      windWavePeriod:       toNum(mh.wind_wave_period_meteofrance_wave?.[i]),
      windWaveDir:          toNum(mh.wind_wave_direction_meteofrance_wave?.[i]),
      swellHeight:          toNum(mh.swell_wave_height_meteofrance_wave?.[i]),
      swellPeriod:          toNum(mh.swell_wave_period_meteofrance_wave?.[i]),
      swellDir:             toNum(mh.swell_wave_direction_meteofrance_wave?.[i]),
      secondarySwellHeight: toNum(mh.secondary_swell_wave_height_meteofrance_wave?.[i]),
      secondarySwellPeriod: toNum(mh.secondary_swell_wave_period_meteofrance_wave?.[i]),
      secondarySwellDir:    toNum(mh.secondary_swell_wave_direction_meteofrance_wave?.[i]),
      currentSpeedKt:       curKmh !== null ? +(curKmh * KMH_TO_KT).toFixed(2) : null,
      currentSpeedMs:       curKmh !== null ? +(curKmh / 3.6).toFixed(2) : null,
      currentDir:           toNum(mh.ocean_current_direction_meteofrance_currents?.[i]),
      sstC:                 toNum(mh.sea_surface_temperature_meteofrance_currents?.[i]),
      seaLevelM:            toNum(mh.sea_level_height_msl_meteofrance_currents?.[i]),
    });
  }

  const ah = siteWeather.hourly || {};
  const times = ah.time || [];
  const catchments = site.catchments || [];
  const totalEcmwfWeight = catchments.reduce((acc, c) => acc + c.weight, 0) || 1;
  const activeRainGauges = gwrc.rainGauges.filter(g => g.ok);
  const activeFlowGauges = gwrc.flowGauges.filter(g => g.ok);

  let past14dGwrcRainSum = 0;
  let past14dEcmwfRainSum = 0;
  let gwrcRainMatchedHours = 0;

  const hours = times.map((timeStr, idx) => {
    const siteRain = toNum(ah.precipitation?.[idx]) ?? toNum(ah.rain?.[idx]) ?? 0;

    // 1. ECMWF modelled inland catchment rainfall (or site rain for offshore fishing marks)
    let ecmwfCatchmentRainMm = 0;
    const ecmwfBreakdown = catchments.length > 0
      ? catchments.map((c, ci) => {
          const ch = catchmentWeathers[ci]?.hourly;
          const val = toNum(ch?.precipitation?.[idx]) ?? toNum(ch?.rain?.[idx]) ?? 0;
          ecmwfCatchmentRainMm += val * (c.weight / totalEcmwfWeight);
          return { name: c.name, mm: val, weight: c.weight, source: 'ecmwf' };
        })
      : [{ name: site.name, mm: siteRain, weight: 1, source: 'ecmwf' }];
    if (catchments.length === 0) ecmwfCatchmentRainMm = siteRain;

    // 2. GWRC real physical rain gauges (if available for this historical hour)
    let gwrcRainSum = 0;
    let gwrcWeightSum = 0;
    const gwrcRainBreakdown = [];
    for (const g of activeRainGauges) {
      const v = g.byHour.get(timeStr);
      if (v !== undefined) {
        gwrcRainSum += v * g.weight;
        gwrcWeightSum += g.weight;
        gwrcRainBreakdown.push({ name: g.label, site: g.site, mm: v, weight: g.weight, source: 'gwrc' });
      }
    }

    const hasGwrcRain = gwrcWeightSum > 0;
    const gwrcCatchmentRainMm = hasGwrcRain ? +(gwrcRainSum / gwrcWeightSum).toFixed(2) : null;
    const catchmentRainMm = hasGwrcRain ? gwrcCatchmentRainMm : +ecmwfCatchmentRainMm.toFixed(2);
    const rainSource = hasGwrcRain ? 'gwrc' : 'ecmwf';

    if (hasGwrcRain) {
      past14dGwrcRainSum += gwrcCatchmentRainMm;
      past14dEcmwfRainSum += ecmwfCatchmentRainMm;
      gwrcRainMatchedHours++;
    }

    // 3. GWRC real river flow gauges (m³/s -> normalized excess discharge index)
    let flowExcessWeighted = 0;
    let flowWeightSum = 0;
    let primaryFlowM3s = null;
    let primaryFlowLabel = null;
    const flowBreakdown = [];
    for (const fg of activeFlowGauges) {
      const v = fg.byHour.get(timeStr);
      if (v !== undefined) {
        const span = Math.max(1, (fg.dirtyFlow || 60) - (fg.baseFlow || 10));
        const excess = Math.max(0, (v - (fg.baseFlow || 10)) / span);
        flowExcessWeighted += excess * fg.weight;
        flowWeightSum += fg.weight;
        if (primaryFlowM3s === null) {
          primaryFlowM3s = +v.toFixed(2);
          primaryFlowLabel = fg.label;
        }
        flowBreakdown.push({
          name: fg.label,
          site: fg.site,
          flowM3s: +v.toFixed(2),
          baseFlow: fg.baseFlow,
          dirtyFlow: fg.dirtyFlow,
          excess: +excess.toFixed(2),
          weight: fg.weight,
        });
      }
    }
    const riverExcessIndex = flowWeightSum > 0 ? +(flowExcessWeighted / flowWeightSum).toFixed(3) : null;

    const m = marineByTime.get(timeStr) || null;

    const waveHeight = m?.ecmwfWaveHeight ?? m?.mfwamWaveHeight ?? null;
    const wavePeriod = m?.ecmwfWavePeriod ?? m?.mfwamWavePeriod ?? null;
    const waveDir    = m?.ecmwfWaveDir    ?? m?.mfwamWaveDir    ?? null;

    const localHour = parseInt(timeStr.slice(11, 13), 10);
    const dateKey   = timeStr.slice(0, 10);

    return {
      time: timeStr,
      dateKey,
      localHour,
      // Atmospheric (ECMWF IFS 9 km)
      windSpeedKt:          toNum(ah.wind_speed_10m?.[idx]),
      windGustKt:           toNum(ah.wind_gusts_10m?.[idx]),
      windDir:              toNum(ah.wind_direction_10m?.[idx]),
      siteRainMm:           siteRain,
      catchmentRainMm,
      ecmwfCatchmentRainMm: +ecmwfCatchmentRainMm.toFixed(2),
      gwrcCatchmentRainMm,
      rainSource,
      catchmentBreakdown:   hasGwrcRain ? gwrcRainBreakdown : ecmwfBreakdown,
      // River flow (GWRC live gauges)
      primaryFlowM3s,
      primaryFlowLabel,
      riverExcessIndex,
      flowBreakdown,
      airTempC:             toNum(ah.temperature_2m?.[idx]),
      cloudCoverPct:        toNum(ah.cloud_cover?.[idx]),
      pressureHpa:          toNum(ah.surface_pressure?.[idx]),
      // Marine
      hasMarine:            m !== null && waveHeight !== null,
      waveHeight,
      wavePeriod,
      waveDir,
      ecmwfWaveHeight:      m?.ecmwfWaveHeight ?? null,
      mfwamWaveHeight:      m?.mfwamWaveHeight ?? null,
      windWaveHeight:       m?.windWaveHeight ?? null,
      windWavePeriod:       m?.windWavePeriod ?? null,
      windWaveDir:          m?.windWaveDir ?? null,
      swellHeight:          m?.swellHeight ?? null,
      swellPeriod:          m?.swellPeriod ?? null,
      swellDir:             m?.swellDir ?? null,
      secondarySwellHeight: m?.secondarySwellHeight ?? null,
      secondarySwellPeriod: m?.secondarySwellPeriod ?? null,
      secondarySwellDir:    m?.secondarySwellDir ?? null,
      currentSpeedKt:       m?.currentSpeedKt ?? null,
      currentSpeedMs:       m?.currentSpeedMs ?? null,
      currentDir:           m?.currentDir ?? null,
      sstC:                 m?.sstC ?? null,
      seaLevelM:            m?.seaLevelM ?? null,
    };
  });

  const nowNz = formatNowInTimezone(siteWeather.timezone || 'Pacific/Auckland');
  let nowIdx = hours.findIndex(h => h.time >= nowNz);
  if (nowIdx < 0) nowIdx = hours.length - 1;

  const primaryFlowGauge = activeFlowGauges[0] || null;
  const dataset = {
    site,
    fetchedAt: new Date().toISOString(),
    timezone: siteWeather.timezone || 'Pacific/Auckland',
    timezoneAbbr: siteWeather.timezone_abbreviation || 'NZDT',
    nowIdx,
    hours,
    gwrcMeta: {
      available: gwrc.available,
      rainAvailable: gwrc.rainAvailable,
      flowAvailable: gwrc.flowAvailable,
      sourceMode: gwrc.sourceMode,
      rainGauges: gwrc.rainGauges.map(g => ({
        label: g.label, site: g.site, weight: g.weight, ok: g.ok,
        sum14d: g.sum, latest: g.latest, latestTime: g.latestTime,
      })),
      flowGauges: gwrc.flowGauges.map(g => ({
        label: g.label, site: g.site, weight: g.weight, ok: g.ok,
        baseFlow: g.baseFlow, dirtyFlow: g.dirtyFlow,
        latest: g.latest, latestTime: g.latestTime, peak: g.peak, peakTime: g.peakTime,
      })),
      primaryFlowGauge: primaryFlowGauge ? {
        label: primaryFlowGauge.label,
        site: primaryFlowGauge.site,
        latest: primaryFlowGauge.latest,
        peak: primaryFlowGauge.peak,
        peakTime: primaryFlowGauge.peakTime,
        baseFlow: primaryFlowGauge.baseFlow,
        dirtyFlow: primaryFlowGauge.dirtyFlow,
      } : null,
      past14dGwrcRainSum: +past14dGwrcRainSum.toFixed(1),
      past14dEcmwfRainSum: +past14dEcmwfRainSum.toFixed(1),
      gwrcRainMatchedHours,
    },
    gridMeta: {
      atmosLat: siteWeather.latitude,
      atmosLon: siteWeather.longitude,
      marineLat: marine.latitude,
      marineLon: marine.longitude,
      catchmentGrids: catchmentWeathers.map((cw, i) => ({
        name: site.catchments[i]?.name,
        lat: cw.latitude,
        lon: cw.longitude,
      })),
      atmosUrl,
      marineUrl,
    },
  };

  memoryCache.set(cacheKey, { fetchedAt: Date.now(), dataset });
  return dataset;
}

function formatNowInTimezone(tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  const hr = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hr}:00`;
}
