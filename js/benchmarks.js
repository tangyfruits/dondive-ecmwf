/**
 * SwellMap (1–10) & MetService NZ (1–10) Boating Rating benchmark loader.
 *
 * Reads the static snapshot data/benchmarks-latest.json (refreshed hourly by
 * GitHub Actions) and provides hour-level and daylight-best daily lookups for
 * side-by-side comparison across all 9 preconfigured DonDive locations.
 */

let cachedBenchmarks = null;
let inflightPromise = null;

export async function loadBenchmarks({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedBenchmarks) return cachedBenchmarks;
  if (!forceRefresh && inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const bust = forceRefresh ? `?t=${Date.now()}` : '';
      const res = await fetch(`./data/benchmarks-latest.json${bust}`, {
        cache: forceRefresh ? 'no-store' : 'default',
      });
      if (!res.ok) return null;
      const data = await res.json();
      cachedBenchmarks = data;
      return data;
    } catch {
      return null;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

function findNearestSlot(slots, dateKey, localHour, maxHourGap = 2) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  let best = null;
  let bestDiff = Infinity;
  for (const s of slots) {
    if (s.date !== dateKey) continue;
    const diff = Math.abs((s.hour ?? 0) - localHour);
    if (diff <= maxHourGap && diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best;
}

function findBestDaylightSlot(slots, dateKey, minHour = 5, maxHour = 19) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  let best = null;
  for (const s of slots) {
    if (s.date !== dateKey) continue;
    if (s.hour < minHour || s.hour > maxHour) continue;
    if (!best || s.rating > best.rating) {
      best = s;
    }
  }
  return best;
}

export function getBenchmarkForHour(benchmarks, siteId, dateKey, localHour, maxHourGap = 3) {
  const entry = benchmarks?.sites?.[siteId];
  if (!entry) return null;

  const sm = entry.swellmap;
  const ms = entry.metservice;
  const smSlot = sm?.ok ? findNearestSlot(sm.slots, dateKey, localHour, maxHourGap) : null;
  const msSlot = ms?.ok ? findNearestSlot(ms.slots, dateKey, localHour, maxHourGap) : null;

  if (!smSlot && !msSlot) return null;

  return {
    generatedAt: benchmarks.generatedAt || null,
    swellmap: smSlot
      ? {
          rating: smSlot.rating,
          hour: smSlot.hour,
          windKt: smSlot.windKt ?? null,
          gustKt: smSlot.gustKt ?? null,
          seaM: smSlot.seaM ?? null,
          url: sm.url || null,
        }
      : null,
    metservice: msSlot
      ? {
          rating: msSlot.rating,
          label: msSlot.label || ratingBandEn(msSlot.rating),
          hour: msSlot.hour,
          wind: msSlot.wind || null,
          sea: msSlot.sea || null,
          locationName: ms.locationName || null,
          isNearest: Boolean(ms.isNearest),
          url: ms.url || null,
        }
      : null,
  };
}

export function getBenchmarkForDay(benchmarks, siteId, dateKey, mode = 'diving') {
  const entry = benchmarks?.sites?.[siteId];
  if (!entry) return null;

  const minH = mode === 'fishing' ? 5 : 6;
  const smSlot = entry.swellmap?.ok ? findBestDaylightSlot(entry.swellmap.slots, dateKey, minH, 19) : null;
  const msSlot = entry.metservice?.ok ? findBestDaylightSlot(entry.metservice.slots, dateKey, minH, 19) : null;

  if (!smSlot && !msSlot) return null;
  return {
    swellmap: smSlot ? { rating: smSlot.rating, hour: smSlot.hour } : null,
    metservice: msSlot ? { rating: msSlot.rating, label: msSlot.label, hour: msSlot.hour } : null,
  };
}

export function ratingBandEn(r) {
  if (r >= 7) return 'Good';
  if (r >= 4) return 'OK';
  return 'Bad';
}

export function ratingBandZh(r) {
  if (r >= 7) return '好';
  if (r >= 4) return '一般';
  return '差';
}

export function ratingColor10(r) {
  if (r === null || r === undefined) return 'var(--text-muted)';
  if (r >= 8) return 'var(--rating-epic)';
  if (r >= 6.5) return 'var(--rating-good)';
  if (r >= 4) return 'var(--rating-marginal)';
  return 'var(--rating-poor)';
}

export function formatRating10(r) {
  if (r === null || r === undefined) return '—';
  return Number.isInteger(r) ? `${r}` : r.toFixed(1);
}
