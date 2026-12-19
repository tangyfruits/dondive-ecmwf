/**
 * Open-Meteo ECMWF & Marine data client for DonDive.
 *
 * Data provenance (verified live):
 * 1. Atmospheric (wind, gusts, precipitation, rain, temperature, pressure):
 *    ECMWF IFS HRES 9 km via https://api.open-meteo.com/v1/forecast?models=ecmwf_ifs
 *    - 14 past days + 7 forecast days (504 hourly steps) for both the dive site
 *      and its weighted inland rain catchment point(s).
 * 2. Marine waves, spectral partition & ocean currents:
 *    https://marine-api.open-meteo.com/v1/marine?models=ecmwf_wam,meteofrance_wave,meteofrance_currents&cell_selection=sea
 *    - Combined sea state: ECMWF WAM 9 km (wave_height, wave_period, wave_direction)
 *    - Wind-wave vs swell partition: Météo-France MFWAM 9 km (ECMWF-wind-forced)
 *    - Ocean currents, SST & sea level (tides+surge): Mercator / Météo-France Currents 9 km
 *      (ECMWF IFS/WAM open data does not include ocean currents)
 */

const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast';
const MARINE_BASE   = 'https://marine-api.open-meteo.com/v1/marine';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const memoryCache = new Map();

const KMH_TO_KT = 1 / 1.852;

function toNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Fetch ECMWF IFS 9 km atmospheric + 14-day historical rain for the dive site
 * and all of its catchment points in a single batched Open-Meteo request.
 */
async function fetchAtmosphericBatch(site) {
  const points = [
    { lat: site.siteLat, lon: site.siteLon, label: 'site' },
    ...site.catchments.map(c => ({ lat: c.lat, lon: c.lon, label: c.name })),
  ];

  const lats = points.map(p => p.lat.toFixed(4)).join(',');
  const lons = points.map(p => p.lon.toFixed(4)).join(',');

  const params = new URLSearchParams({
    latitude: lats,
    longitude: lons,
    models: 'ecmwf_ifs',
    hourly: [
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'precipitation',
      'rain',
      'temperature_2m',
      'cloud_cover',
      'surface_pressure',
    ].join(','),
    wind_speed_unit: 'kn',
    past_days: '14',
    forecast_days: '7',
    timezone: 'Pacific/Auckland',
  });

  const url = `${FORECAST_BASE}?${params.toString()}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`ECMWF IFS request failed (HTTP ${res.status})`);
  }
  const raw = await res.json();
  // Open-Meteo returns an array for multi-coordinate requests, or a single object for 1 coordinate
  const list = Array.isArray(raw) ? raw : [raw];
  return {
    siteWeather: list[0],
    catchmentWeathers: list.slice(1),
    url,
  };
}

/**
 * Fetch ECMWF WAM 9 km + MFWAM 9 km wave partition + Mercator 9 km ocean currents
 * for the site's marine grid cell (3 past days for swell-stir memory + 7 forecast days).
 */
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
 * Merge atmospheric (14d past + 7d forecast) and marine (3d past + 7d forecast)
 * into a unified hourly timeline aligned by ISO timestamp string.
 */
export async function fetchSiteDataset(site, { forceRefresh = false } = {}) {
  const cacheKey = `${site.id}:${site.siteLat},${site.siteLon}:${site.marineLat},${site.marineLon}`;
  const cached = memoryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.dataset;
  }

  const [{ siteWeather, catchmentWeathers, url: atmosUrl }, { marine, url: marineUrl }] =
    await Promise.all([
      fetchAtmosphericBatch(site),
      fetchMarineData(site),
    ]);

  // Index marine arrays by ISO timestamp
  const mh = marine.hourly || {};
  const marineByTime = new Map();
  const mTimes = mh.time || [];
  for (let i = 0; i < mTimes.length; i++) {
    const curKmh = toNum(mh.ocean_current_velocity_meteofrance_currents?.[i]);
    marineByTime.set(mTimes[i], {
      ecmwfWaveHeight:     toNum(mh.wave_height_ecmwf_wam?.[i]),
      ecmwfWavePeriod:     toNum(mh.wave_period_ecmwf_wam?.[i]),
      ecmwfWaveDir:        toNum(mh.wave_direction_ecmwf_wam?.[i]),

      mfwamWaveHeight:     toNum(mh.wave_height_meteofrance_wave?.[i]),
      mfwamWavePeriod:     toNum(mh.wave_period_meteofrance_wave?.[i]),
      mfwamWaveDir:        toNum(mh.wave_direction_meteofrance_wave?.[i]),

      windWaveHeight:      toNum(mh.wind_wave_height_meteofrance_wave?.[i]),
      windWavePeriod:      toNum(mh.wind_wave_period_meteofrance_wave?.[i]),
      windWaveDir:         toNum(mh.wind_wave_direction_meteofrance_wave?.[i]),

      swellHeight:         toNum(mh.swell_wave_height_meteofrance_wave?.[i]),
      swellPeriod:         toNum(mh.swell_wave_period_meteofrance_wave?.[i]),
      swellDir:            toNum(mh.swell_wave_direction_meteofrance_wave?.[i]),

      secondarySwellHeight: toNum(mh.secondary_swell_wave_height_meteofrance_wave?.[i]),
      secondarySwellPeriod: toNum(mh.secondary_swell_wave_period_meteofrance_wave?.[i]),
      secondarySwellDir:    toNum(mh.secondary_swell_wave_direction_meteofrance_wave?.[i]),

      currentSpeedKt:      curKmh !== null ? +(curKmh * KMH_TO_KT).toFixed(2) : null,
      currentSpeedMs:      curKmh !== null ? +(curKmh / 3.6).toFixed(2) : null,
      currentDir:          toNum(mh.ocean_current_direction_meteofrance_currents?.[i]),
      sstC:                toNum(mh.sea_surface_temperature_meteofrance_currents?.[i]),
      seaLevelM:           toNum(mh.sea_level_height_msl_meteofrance_currents?.[i]),
    });
  }

  // Build weighted catchment rainfall series aligned with siteWeather.hourly.time
  const ah = siteWeather.hourly || {};
  const times = ah.time || [];
  const totalWeight = site.catchments.reduce((acc, c) => acc + c.weight, 0) || 1;

  const hours = times.map((timeStr, idx) => {
    // Weighted inland catchment rain (mm/h)
    let catchmentRainMm = 0;
    const catchmentBreakdown = site.catchments.map((c, ci) => {
      const ch = catchmentWeathers[ci]?.hourly;
      const val = toNum(ch?.precipitation?.[idx]) ?? toNum(ch?.rain?.[idx]) ?? 0;
      catchmentRainMm += val * (c.weight / totalWeight);
      return { name: c.name, mm: val, weight: c.weight };
    });

    const m = marineByTime.get(timeStr) || null;
    const siteRain = toNum(ah.precipitation?.[idx]) ?? toNum(ah.rain?.[idx]) ?? 0;

    // Prefer ECMWF WAM 9 km for total wave height, fallback to MFWAM if missing
    const waveHeight = m?.ecmwfWaveHeight ?? m?.mfwamWaveHeight ?? null;
    const wavePeriod = m?.ecmwfWavePeriod ?? m?.mfwamWavePeriod ?? null;
    const waveDir    = m?.ecmwfWaveDir    ?? m?.mfwamWaveDir    ?? null;

    // Parse local hour directly from ISO string "YYYY-MM-DDTHH:00"
    const localHour = parseInt(timeStr.slice(11, 13), 10);
    const dateKey   = timeStr.slice(0, 10);

    return {
      time: timeStr,
      dateKey,
      localHour,
      // Atmospheric (ECMWF IFS 9 km)
      windSpeedKt:    toNum(ah.wind_speed_10m?.[idx]),
      windGustKt:     toNum(ah.wind_gusts_10m?.[idx]),
      windDir:        toNum(ah.wind_direction_10m?.[idx]),
      siteRainMm:     siteRain,
      catchmentRainMm: +catchmentRainMm.toFixed(2),
      catchmentBreakdown,
      airTempC:       toNum(ah.temperature_2m?.[idx]),
      cloudCoverPct:  toNum(ah.cloud_cover?.[idx]),
      pressureHpa:    toNum(ah.surface_pressure?.[idx]),
      // Marine
      hasMarine:      m !== null && waveHeight !== null,
      waveHeight,
      wavePeriod,
      waveDir,
      ecmwfWaveHeight: m?.ecmwfWaveHeight ?? null,
      mfwamWaveHeight: m?.mfwamWaveHeight ?? null,
      windWaveHeight:  m?.windWaveHeight ?? null,
      windWavePeriod:  m?.windWavePeriod ?? null,
      windWaveDir:     m?.windWaveDir ?? null,
      swellHeight:     m?.swellHeight ?? null,
      swellPeriod:     m?.swellPeriod ?? null,
      swellDir:        m?.swellDir ?? null,
      secondarySwellHeight: m?.secondarySwellHeight ?? null,
      secondarySwellPeriod: m?.secondarySwellPeriod ?? null,
      secondarySwellDir:    m?.secondarySwellDir ?? null,
      currentSpeedKt:  m?.currentSpeedKt ?? null,
      currentSpeedMs:  m?.currentSpeedMs ?? null,
      currentDir:      m?.currentDir ?? null,
      sstC:            m?.sstC ?? null,
      seaLevelM:       m?.seaLevelM ?? null,
    };
  });

  // Identify the "now" index in Pacific/Auckland local time
  const nowNz = formatNowInTimezone(siteWeather.timezone || 'Pacific/Auckland');
  let nowIdx = hours.findIndex(h => h.time >= nowNz);
  if (nowIdx < 0) nowIdx = hours.length - 1;

  const dataset = {
    site,
    fetchedAt: new Date().toISOString(),
    timezone: siteWeather.timezone || 'Pacific/Auckland',
    timezoneAbbr: siteWeather.timezone_abbreviation || 'NZDT',
    nowIdx,
    hours,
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
