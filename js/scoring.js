/**
 * Transparent Physics-Inspired Dive Scoring Engine.
 *
 * Separates diving quality into two explicit dimensions the diver cares about:
 *   1. CALMNESS (anti-chop & low surge):
 *      - Directional wind chop (ECMWF IFS 9 km wind & gusts vs site shelter arc)
 *      - Short-period wind-wave chop & steepness (H / L, where L ≈ 1.56 * T^2)
 *      - Swell surge energy (height + period + directional exposure)
 *      - Wind/wave-against-current steepening + strong drift current penalty
 *   2. VISIBILITY (underwater clarity — lagged & cumulative):
 *      - Exponentially decayed 7-day inland catchment rainfall (ECMWF IFS 9 km)
 *      - Exponentially decayed 72-hour antecedent swell sediment resuspension
 *      - River/harbour plume steering by ocean current & wind direction
 *      - Surface agitation penalty (active breaking chop clouds shallow entry)
 *
 * Overall Dive Score uses a bottleneck-aware blend so that great calmness + brown
 * runoff water (or gin-clear water + 2.5 m chop) never scores "Good".
 */

export const DEFAULT_TUNING = {
  maxComfortWindKt: 16,      // Onshore wind speed (kt) where chop becomes bad
  maxComfortSwellM: 1.5,     // Exposed swell height (m) where surge becomes heavy
  runoffHalfLifeScale: 1.0,  // Multiplier on site.runoffHalfLifeHours
  rainSensitivityScale: 1.0, // Multiplier on site.rainSensitivityMm (higher = more tolerant)
  swellStirWeight: 1.0,      // Multiplier on 72h antecedent swell turbidity
  calmVsVisBias: 0.50,       // 0.5 = equal weight; >0.5 favors calmness; <0.5 favors visibility
  bottleneckStrength: 0.50,  // How strongly the worse of (calm, vis) drags down overall score
};

const TUNING_KEY = 'dondive_ecmwf_tuning_v1';

export function loadTuning() {
  try {
    const raw = localStorage.getItem(TUNING_KEY);
    if (!raw) return { ...DEFAULT_TUNING };
    return { ...DEFAULT_TUNING, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_TUNING };
  }
}

export function saveTuning(tuning) {
  localStorage.setItem(TUNING_KEY, JSON.stringify(tuning));
}

/** Smallest angular difference in [0, 180] degrees */
export function angleDiff(a, b) {
  const d = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return d;
}

/**
 * Directional exposure factor in [minFloor, 1.0].
 * Returns 1.0 when wave/wind arrives directly from site.exposureBearing,
 * tapering smoothly to minFloor when arriving from directly behind land (offshore).
 */
export function directionalExposure(incomingBearing, siteBearing, halfAngle, minFloor) {
  if (incomingBearing === null || incomingBearing === undefined) return 0.7;
  const diff = angleDiff(incomingBearing, siteBearing);
  if (diff <= halfAngle * 0.5) return 1.0;
  if (diff >= 180 - halfAngle * 0.35) return minFloor;
  const t = (diff - halfAngle * 0.5) / ((180 - halfAngle * 0.35) - halfAngle * 0.5);
  // Smooth cosine ease
  const ease = 0.5 * (1 + Math.cos(Math.PI * Math.min(Math.max(t, 0), 1)));
  return minFloor + (1 - minFloor) * ease;
}

/** Convert compass bearing (degrees) to 16-point cardinal label */
export function bearingToCompass(deg) {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '—';
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}

/** Classify shelter label relative to site aspect */
export function windShelterLabel(windDir, site) {
  if (windDir === null || windDir === undefined) return 'Unknown';
  const diff = angleDiff(windDir, site.exposureBearing);
  if (diff >= 130) return 'Offshore (sheltered)';
  if (diff >= 75)  return 'Cross-shore';
  return 'Onshore (exposed)';
}

/** Deep-water wave steepness ratio H / L (L = 1.56 * T^2) */
export function waveSteepness(heightM, periodS) {
  if (!heightM || !periodS || periodS <= 0.5) return 0;
  const wavelength = 1.56 * periodS * periodS;
  return heightM / wavelength;
}

/** Map visibility score (0..100) to an intuitive NZ underwater visibility band */
export function estimateVisibilityMeters(visScore) {
  if (visScore >= 85) return { label: '10–15+ m', band: 'Clear blue',  min: 10, max: 15 };
  if (visScore >= 70) return { label: '6–10 m',   band: 'Good clarity', min: 6,  max: 10 };
  if (visScore >= 52) return { label: '3–6 m',    band: 'Fair / green', min: 3,  max: 6 };
  if (visScore >= 32) return { label: '1.5–3 m',  band: 'Murky',        min: 1.5, max: 3 };
  return                     { label: '< 1.5 m',  band: 'Blown / brown', min: 0.5, max: 1.5 };
}

export function scoreRating(score) {
  if (score >= 80) return { key: 'epic',     label: 'Epic',     color: 'var(--rating-epic)' };
  if (score >= 65) return { key: 'good',     label: 'Good',     color: 'var(--rating-good)' };
  if (score >= 45) return { key: 'marginal', label: 'Marginal', color: 'var(--rating-marginal)' };
  return                  { key: 'poor',     label: 'Poor',     color: 'var(--rating-poor)' };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Score every hour in a fetched dataset, computing lagged catchment rain decay
 * and antecedent swell resuspension across the full 14d-past + 7d-forecast series.
 */
export function scoreDataset(dataset, tuning = DEFAULT_TUNING) {
  if (dataset.site?.activity === 'fishing') {
    return scoreFishingDataset(dataset, tuning);
  }
  const { site, hours } = dataset;
  const rainHalfLife = Math.max(8, site.runoffHalfLifeHours * tuning.runoffHalfLifeScale);
  const rainDecayPerHour = Math.pow(0.5, 1 / rainHalfLife);

  const stirHalfLife = Math.max(8, site.swellStirHalfLifeHours);
  const stirDecayPerHour = Math.pow(0.5, 1 / stirHalfLife);

  const rainSensitivity = Math.max(10, site.rainSensitivityMm * tuning.rainSensitivityScale);

  let decayedRainMm = 0;
  let decayedRiverPulse = 0;
  let decayedSwellEnergy = 0;

  const scoredHours = hours.map((h, idx) => {
    // 1. Update lagged historical catchment rain load (GWRC past + ECMWF forecast)
    decayedRainMm = decayedRainMm * rainDecayPerHour + (h.catchmentRainMm || 0);

    // 1b. Update decaying river-discharge turbidity memory from live GWRC flow gauges
    // Excess river discharge (0 at baseflow, 1.0 at dirtyFlow) charges the plume pulse
    // and decays forward with the site's runoff half-life into upcoming forecast hours.
    const hourlyFlowExcess = h.riverExcessIndex ?? 0;
    decayedRiverPulse = Math.max(decayedRiverPulse * rainDecayPerHour, hourlyFlowExcess);

    // Rolling raw rainfall totals (past 24h, 72h, 7d) for human-readable diagnostics
    let rain24h = 0, rain72h = 0, rain7d = 0;
    for (let k = 0; k < 168 && idx - k >= 0; k++) {
      const r = hours[idx - k].catchmentRainMm || 0;
      if (k < 24) rain24h += r;
      if (k < 72) rain72h += r;
      rain7d += r;
    }

    // 2. Compute directional exposure factors
    const windExp = directionalExposure(
      h.windDir, site.exposureBearing, site.exposureHalfAngle, site.minWindShelter
    );
    const swellDirForExp = h.swellDir ?? h.waveDir;
    const swellExp = directionalExposure(
      swellDirForExp, site.exposureBearing, site.exposureHalfAngle, site.minSwellDiffraction
    );
    const windWaveExp = directionalExposure(
      h.windWaveDir ?? h.windDir, site.exposureBearing, site.exposureHalfAngle, site.minWindShelter
    );

    // 3. Update antecedent swell bottom-stir memory (wave energy proxy H_eff^2 * T)
    const rawSwellH = h.swellHeight ?? h.waveHeight ?? 0;
    const rawSwellT = h.swellPeriod ?? h.wavePeriod ?? 8;
    const effSwellH = rawSwellH * swellExp;
    const hourlyWavePower = effSwellH * effSwellH * Math.max(rawSwellT, 4);
    // Keep a normalized running energy index (1.0 ≈ sustained 1.0 m @ 10 s swell)
    const normalizedPower = hourlyWavePower / 10;
    decayedSwellEnergy = decayedSwellEnergy * stirDecayPerHour + normalizedPower * (1 - stirDecayPerHour);

    // If we don't have marine forecast data for this older historical hour (days -14..-4),
    // store only the rain/flow history & atmospheric fields.
    if (!h.hasMarine) {
      return {
        ...h,
        rainLoadMm: +decayedRainMm.toFixed(1),
        riverPulseIndex: +decayedRiverPulse.toFixed(2),
        rain24h: +rain24h.toFixed(1),
        rain72h: +rain72h.toFixed(1),
        rain7d: +rain7d.toFixed(1),
        swellStirIndex: +decayedSwellEnergy.toFixed(2),
        scores: null,
      };
    }

    // ── CALMNESS (ANTI-CHOP, LOW SURGE & SAFE DRIFT) SUB-SCORE ─────────────
    const windScale  = clamp((tuning.maxComfortWindKt ?? DEFAULT_TUNING.maxComfortWindKt) / DEFAULT_TUNING.maxComfortWindKt, 0.65, 1.6);
    const swellScale = clamp((tuning.maxComfortSwellM ?? DEFAULT_TUNING.maxComfortSwellM) / DEFAULT_TUNING.maxComfortSwellM, 0.65, 1.6);

    const windKt = h.windSpeedKt ?? 0;
    const gustKt = h.windGustKt ?? windKt;
    const gustExcess = Math.max(0, gustKt - windKt * 1.25);
    const effWindKt = (windKt * 0.72 + gustKt * 0.28 + gustExcess * 0.18) * windExp;
    const effGustKt = gustKt * windExp;

    // Wind chop penalty (0..62 pts)
    const windChopPenalty = clamp(Math.pow(effWindKt / (11.5 * windScale), 1.65) * 38, 0, 62);

    // Combined total sea height & short-period wind-wave chop (avoid double-counting)
    const totalSeaM = Math.max(h.ecmwfWaveHeight ?? 0, h.mfwamWaveHeight ?? 0, h.waveHeight ?? 0);
    const effSeaM = totalSeaM * Math.max(swellExp, site.minSwellDiffraction ?? 0.45);
    const wwH = (h.windWaveHeight ?? 0) * windWaveExp;
    const wwT = h.windWavePeriod ?? 4.5;
    const steep = waveSteepness(wwH, wwT);
    const windWavePenalty = clamp(Math.max(0, wwH - 0.20) * 22 + Math.max(0, (steep - 0.015) * 320), 0, 44);

    // Swell & underwater reef surge penalty (0..52 pts)
    const surgeH = Math.max(effSwellH, effSeaM * 0.85);
    const periodMultiplier = rawSwellT >= 11 ? 1 + (rawSwellT - 10) * 0.06 : 1.0;
    const swellRatio = Math.max(0, surgeH * periodMultiplier - 0.20) / Math.max(0.6, 1.10 * swellScale);
    const swellSurgePenalty = clamp(Math.pow(swellRatio, 1.55) * 34, 0, 52);

    const combinedWavePenalty = Math.max(swellSurgePenalty, windWavePenalty) + Math.min(swellSurgePenalty, windWavePenalty) * 0.35;

    // Ocean current drift + wind/wave-against-current stacking penalty (0..45 pts)
    const curKt = h.currentSpeedKt ?? 0;
    let opposingFactor = 0;
    if (h.currentDir !== null && h.waveDir !== null) {
      const waveTowards = (h.waveDir + 180) % 360;
      const oppAngle = angleDiff(waveTowards, h.currentDir);
      if (oppAngle > 110) {
        opposingFactor = (oppAngle - 110) / 70; // 0..1
      }
    }
    const driftPenalty = clamp(Math.pow(Math.max(0, curKt - 0.35) / 1.15, 1.45) * 26, 0, 42);
    const waveCurrentConflictPenalty = clamp(
      opposingFactor * curKt * Math.max(0.4, totalSeaM) * 11,
      0,
      20
    );
    const currentPenalty = clamp(driftPenalty + waveCurrentConflictPenalty, 0, 48);

    let calmScore = clamp(
      Math.round(100 - (windChopPenalty + combinedWavePenalty + currentPenalty)),
      0,
      100
    );

    // Realistic Wellington / Cook Strait diving safety ceilings:
    // Ensures high wind/gusts (even offshore), big total sea, or ripping tidal
    // currents (>1.4 kt) can never read "Good" or "Epic".
    let calmCap = 100;

    // Exposed wind & gust caps
    if (effWindKt >= 18 * windScale || effGustKt >= 25 * windScale) {
      calmCap = Math.min(calmCap, 18);
    } else if (effWindKt >= 14 * windScale || effGustKt >= 20 * windScale) {
      calmCap = Math.min(calmCap, 32);
    } else if (effWindKt >= 11 * windScale || effGustKt >= 16 * windScale) {
      calmCap = Math.min(calmCap, 48);
    } else if (effWindKt >= 8.5 * windScale) {
      calmCap = Math.min(calmCap, 64);
    }

    // Raw wind/gust safety cap even in offshore lee (katabatic gusts & wrapping chop)
    if (windKt >= 22 * windScale || gustKt >= 30 * windScale) {
      calmCap = Math.min(calmCap, 28);
    } else if (windKt >= 17 * windScale || gustKt >= 24 * windScale) {
      calmCap = Math.min(calmCap, 42);
    } else if (windKt >= 14 * windScale || gustKt >= 20 * windScale) {
      calmCap = Math.min(calmCap, 54);
    }

    // Combined exposed sea / short chop caps
    if (effSeaM >= 1.8 * swellScale || wwH >= 1.2 * swellScale) {
      calmCap = Math.min(calmCap, 22);
    } else if (effSeaM >= 1.35 * swellScale || wwH >= 0.90 * swellScale) {
      calmCap = Math.min(calmCap, 38);
    } else if (effSeaM >= 1.00 * swellScale || wwH >= 0.65 * swellScale) {
      calmCap = Math.min(calmCap, 54);
    } else if (effSeaM >= 0.75 * swellScale) {
      calmCap = Math.min(calmCap, 72);
    }

    // Strong tidal current caps (shore/reef divers cannot safely swim against 1.5–4 kt rips)
    if (curKt >= 2.0) {
      calmCap = Math.min(calmCap, 20);
    } else if (curKt >= 1.4) {
      calmCap = Math.min(calmCap, 36);
    } else if (curKt >= 1.0) {
      calmCap = Math.min(calmCap, 52);
    } else if (curKt >= 0.7) {
      calmCap = Math.min(calmCap, 68);
    }

    calmScore = Math.min(calmScore, calmCap);

    // ── VISIBILITY SUB-SCORE (LAGGED RAIN + GWRC RIVER PULSE + SWELL STIR) ──
    // Catchment rain runoff penalty (0..62 pts)
    const rainRatio = decayedRainMm / rainSensitivity;
    const rawRainPenalty = clamp(65 * (1 - Math.exp(-rainRatio * 1.15)), 0, 64);

    // GWRC river flow discharge turbidity penalty (0..58 pts)
    const rawRiverPenalty = clamp(
      58 * (1 - Math.exp(-(decayedRiverPulse / Math.max(0.5, tuning.rainSensitivityScale)) * 1.05)),
      0,
      58
    );

    // Combine rainfall load & river discharge without double-counting:
    // if the river spiked above baseflow, it captures saturated-ground runoff directly.
    const combinedRunoffPenalty = clamp(
      Math.max(rawRainPenalty, rawRiverPenalty * 0.85 + rawRainPenalty * 0.25),
      0,
      64
    );
    const riverExtraPenalty = Math.max(0, combinedRunoffPenalty - rawRainPenalty);

    // Antecedent 72h swell sediment resuspension penalty (0..42 pts)
    const stirPenalty = clamp(
      Math.pow(decayedSwellEnergy, 0.9) * 16 * tuning.swellStirWeight,
      0,
      42
    );

    // Plume steering modifier: if rainLoad or riverPulse is elevated and current pushes
    // harbour/river outflow toward the site, add extra turbidity penalty; if pushing away, bonus.
    const effectiveRunoffSignal = Math.max(decayedRainMm, decayedRiverPulse * 28);
    let plumePenalty = 0;
    if (effectiveRunoffSignal > 3 && site.plumeFromBearing !== undefined && h.currentDir !== null) {
      const plumePushDir = (site.plumeFromBearing + 180) % 360;
      const align = Math.cos((angleDiff(h.currentDir, plumePushDir) * Math.PI) / 180);
      const scale = clamp(effectiveRunoffSignal / 25, 0.2, 1.0);
      plumePenalty = clamp(align * 14 * (site.plumeSensitivity ?? 0.25) * 4 * scale, -6, 14);
    }

    // Active shallow surf agitation clouds entry visibility slightly
    const activeSurfPenalty = clamp(Math.max(0, effSwellH - 0.6) * 8 + Math.max(0, wwH - 0.5) * 6, 0, 14);

    const visScore = clamp(
      Math.round(100 - (combinedRunoffPenalty + stirPenalty + plumePenalty + activeSurfPenalty)),
      0,
      100
    );

    // ── OVERALL DIVE SCORE (SAFETY-FIRST BOTTLENECK-GATED) ─────────────────
    const weightedMean = calmScore * tuning.calmVsVisBias + visScore * (1 - tuning.calmVsVisBias);
    const bottleneck = Math.min(calmScore, visScore);
    let overall = Math.round(
      bottleneck * tuning.bottleneckStrength + weightedMean * (1 - tuning.bottleneckStrength)
    );
    // Clear blue visibility can never rescue unsafe chop, wind, or ripping current
    overall = Math.min(overall, calmScore + (calmScore < 45 ? 2 : 5));
    overall = Math.min(overall, visScore + (visScore < 45 ? 5 : 10));
    overall = clamp(overall, 0, 100);

    const visEst = estimateVisibilityMeters(visScore);
    const rating = scoreRating(overall);

    // Build concise human-readable limiting factors
    const rainSourceTag = dataset.gwrcMeta?.rainAvailable ? 'GWRC+ECMWF' : 'ECMWF';
    const factors = [
      { key: 'wind',    label: `Wind chop (${windShelterLabel(h.windDir, site)})`, penalty: +windChopPenalty.toFixed(1) },
      { key: 'wwave',   label: 'Short-period wind waves',                           penalty: +windWavePenalty.toFixed(1) },
      { key: 'swell',   label: 'Swell & reef surge',                                penalty: +swellSurgePenalty.toFixed(1) },
      { key: 'current', label: opposingFactor > 0.3 ? 'Current opposing waves' : 'Ocean current drift', penalty: +currentPenalty.toFixed(1) },
      { key: 'rain',    label: `Catchment rain load (${decayedRainMm.toFixed(1)} mm · ${rainSourceTag})`, penalty: +rawRainPenalty.toFixed(1) },
      { key: 'stir',    label: '72h swell sediment stir',                           penalty: +stirPenalty.toFixed(1) },
    ];
    if (decayedRiverPulse >= 0.08 && dataset.gwrcMeta?.flowAvailable) {
      const pfg = dataset.gwrcMeta.primaryFlowGauge;
      factors.push({
        key: 'river',
        label: `GWRC river pulse (${pfg?.label || 'River'} · idx ${decayedRiverPulse.toFixed(2)})`,
        penalty: +(riverExtraPenalty > 0.5 ? riverExtraPenalty : rawRiverPenalty * 0.2).toFixed(1),
      });
    }
    if (Math.abs(plumePenalty) >= 1) {
      factors.push({
        key: 'plume',
        label: plumePenalty > 0 ? 'Current pushing runoff plume onshore' : 'Current pushing plume offshore',
        penalty: +plumePenalty.toFixed(1),
      });
    }

    return {
      ...h,
      rainLoadMm: +decayedRainMm.toFixed(1),
      riverPulseIndex: +decayedRiverPulse.toFixed(2),
      rain24h: +rain24h.toFixed(1),
      rain72h: +rain72h.toFixed(1),
      rain7d: +rain7d.toFixed(1),
      swellStirIndex: +decayedSwellEnergy.toFixed(2),
      windExposure: +windExp.toFixed(2),
      swellExposure: +swellExp.toFixed(2),
      waveSteepness: +steep.toFixed(4),
      opposingCurrentFactor: +opposingFactor.toFixed(2),
      scores: {
        overall,
        calm: calmScore,
        vis: visScore,
        rating,
        visEst,
        penalties: {
          windChop: +windChopPenalty.toFixed(1),
          windWave: +windWavePenalty.toFixed(1),
          swellSurge: +swellSurgePenalty.toFixed(1),
          current: +currentPenalty.toFixed(1),
          rainRunoff: +combinedRunoffPenalty.toFixed(1),
          riverPulse: +rawRiverPenalty.toFixed(1),
          swellStir: +stirPenalty.toFixed(1),
          plume: +plumePenalty.toFixed(1),
          activeSurf: +activeSurfPenalty.toFixed(1),
        },
        factors: factors.sort((a, b) => b.penalty - a.penalty),
        summary: buildVerdictSummary(h, site, {
          overall, calmScore, visScore, decayedRainMm, rain72h, effSwellH, opposingFactor, visEst,
        }),
      },
    };
  });

  // Compute daily best daylight dive windows (06:00–19:00 local) from today onward
  const nowDateKey = scoredHours[dataset.nowIdx]?.dateKey;
  const daysMap = new Map();
  scoredHours.forEach((h, idx) => {
    if (!h.scores || h.dateKey < nowDateKey) return;
    if (h.localHour < 6 || h.localHour > 19) return;
    if (!daysMap.has(h.dateKey)) {
      daysMap.set(h.dateKey, { dateKey: h.dateKey, hours: [] });
    }
    daysMap.get(h.dateKey).hours.push({ hour: h, idx });
  });

  const dailyWindows = [...daysMap.values()].map(d => {
    let bestPos = 0;
    let bestDiveWin = -1;
    let sumOverall = 0, sumCalm = 0, sumVis = 0;
    for (let i = 0; i < d.hours.length; i++) {
      const item = d.hours[i];
      const cur = item.hour.scores.overall;
      sumOverall += cur;
      sumCalm    += item.hour.scores.calm;
      sumVis     += item.hour.scores.vis;

      // Require a realistic 2-hour dive window (entry + dive + exit)
      const prev = i > 0 ? d.hours[i - 1].hour.scores.overall : null;
      const next = i + 1 < d.hours.length ? d.hours[i + 1].hour.scores.overall : null;
      let neighbor = cur;
      if (prev !== null && next !== null) neighbor = Math.max(prev, next);
      else if (prev !== null) neighbor = prev;
      else if (next !== null) neighbor = next;

      const wMin = Math.min(cur, neighbor);
      const wAvg = (cur + neighbor) / 2;
      const diveWin = Math.min(wMin + 8, Math.round(wMin * 0.60 + wAvg * 0.40));

      if (
        diveWin > bestDiveWin ||
        (diveWin === bestDiveWin && cur > d.hours[bestPos].hour.scores.overall)
      ) {
        bestDiveWin = diveWin;
        bestPos = i;
      }
    }

    const best = d.hours[bestPos];
    const n = d.hours.length || 1;
    // Find contiguous "good window" around best hour (within 8 pts of peak, >= 50)
    const threshold = Math.max(50, bestDiveWin - 8);
    let startPos = bestPos, endPos = bestPos;
    while (startPos > 0 && d.hours[startPos - 1].hour.scores.overall >= threshold) startPos--;
    while (endPos < d.hours.length - 1 && d.hours[endPos + 1].hour.scores.overall >= threshold) endPos++;

    return {
      dateKey: d.dateKey,
      bestIdx: best.idx,
      bestHour: best.hour,
      windowScore: clamp(bestDiveWin, 0, 100),
      windowStart: d.hours[startPos].hour.localHour,
      windowEnd: d.hours[endPos].hour.localHour,
      avgOverall: Math.round(sumOverall / n),
      avgCalm: Math.round(sumCalm / n),
      avgVis: Math.round(sumVis / n),
    };
  });

  return {
    ...dataset,
    scoredHours,
    dailyWindows,
  };
}

function buildVerdictSummary(h, site, ctx) {
  const parts = [];
  const shelter = windShelterLabel(h.windDir, site);

  if (ctx.calmScore >= 75) {
    parts.push(`Calm water (${Math.round(h.windSpeedKt ?? 0)} kt ${bearingToCompass(h.windDir)} ${shelter.toLowerCase()}, ${(h.waveHeight ?? 0).toFixed(1)} m wave)`);
  } else if (ctx.calmScore >= 50) {
    parts.push(`Moderate chop/surge (${Math.round(h.windSpeedKt ?? 0)} kt ${bearingToCompass(h.windDir)}, ${(h.waveHeight ?? 0).toFixed(1)} m @ ${Math.round(h.wavePeriod ?? 0)} s)`);
  } else {
    parts.push(`Rough / choppy (${Math.round(h.windSpeedKt ?? 0)} kt ${bearingToCompass(h.windDir)} ${shelter.toLowerCase()}, ${(h.waveHeight ?? 0).toFixed(1)} m wave)`);
  }

  if (ctx.opposingFactor > 0.35 && (h.currentSpeedKt ?? 0) >= 0.6) {
    parts.push(`${h.currentSpeedKt.toFixed(1)} kt current opposing waves`);
  }

  if (ctx.visScore >= 72) {
    parts.push(`clean visibility (~${ctx.visEst.label}, low catchment runoff)`);
  } else if (ctx.decayedRainMm >= 12) {
    parts.push(`reduced viz (~${ctx.visEst.label}) from ${ctx.rain72h.toFixed(0)} mm 72h catchment rain`);
  } else if (ctx.visScore < 55) {
    parts.push(`stirred visibility (~${ctx.visEst.label}) from recent swell energy`);
  } else {
    parts.push(`fair visibility (~${ctx.visEst.label})`);
  }

  return parts.join(' · ') + '.';
}

/**
 * Dedicated Boat Fishing Scoring Model (78m Rise, Hunter Bank, Karori Light, Makara).
 *
 * Uses two fishing-specific pillars:
 *   1. Boat Sea Comfort & Safety (`scores.calm`, 0..100):
 *      - Wind & gusts vs site shelter (offshore banks have minimal land shelter)
 *      - Short-period wind-wave chop & steepness (pounds small boats)
 *      - Swell height (long-period swell is more tolerable in a boat unless > 2.0 m)
 *      - Cook Strait wind/wave-against-current rip danger (Karori Rip, Hunter Bank)
 *   2. Drift & Bite / Fishability (`scores.vis`, 0..100):
 *      - Bottom-holding drift speed (current vs site maxFishingCurrentKt + windage)
 *      - Tidal movement (gentle-to-moderate flow beats dead slack or raging rip)
 *      - Barometric pressure & 6h trend (rapid drop warns of approaching front)
 *      - Active rain squalls on the boat (historical silt does NOT penalize boat fishing)
 */
function scoreFishingDataset(dataset, tuning = DEFAULT_TUNING) {
  const { site, hours } = dataset;
  const maxCurKt = site.maxFishingCurrentKt || 1.7;
  // Scale MetService-calibrated baseline smoothly with Model Lab sliders (default scale = 1.0)
  const windScale  = clamp((tuning.maxComfortWindKt ?? DEFAULT_TUNING.maxComfortWindKt) / DEFAULT_TUNING.maxComfortWindKt, 0.65, 1.6);
  const swellScale = clamp((tuning.maxComfortSwellM ?? DEFAULT_TUNING.maxComfortSwellM) / DEFAULT_TUNING.maxComfortSwellM, 0.65, 1.6);

  const scoredHours = hours.map((h, idx) => {
    // 6-hour barometric pressure trend (hPa)
    const prevP = idx >= 6 ? hours[idx - 6]?.pressureHpa : null;
    const pressureTrend6h = (h.pressureHpa !== null && prevP !== null)
      ? +(h.pressureHpa - prevP).toFixed(1)
      : 0;

    // Tidal movement from sea_level_height_msl (m/hr)
    const prevSl = idx >= 1 ? hours[idx - 1]?.seaLevelM : null;
    const nextSl = idx + 1 < hours.length ? hours[idx + 1]?.seaLevelM : null;
    let tideRateMPerHr = 0;
    if (prevSl !== null && nextSl !== null) {
      tideRateMPerHr = +((nextSl - prevSl) / 2).toFixed(3);
    } else if (h.seaLevelM !== null && prevSl !== null) {
      tideRateMPerHr = +(h.seaLevelM - prevSl).toFixed(3);
    }
    const tideState = Math.abs(tideRateMPerHr) < 0.04
      ? 'slack'
      : tideRateMPerHr > 0 ? 'rising' : 'falling';

    if (!h.hasMarine) {
      return {
        ...h,
        rainLoadMm: 0,
        rain24h: 0,
        rain72h: 0,
        rain7d: 0,
        pressureTrend6h,
        tideRateMPerHr,
        tideState,
        scores: null,
      };
    }

    const windExp = site.openOcean
      ? Math.max(site.minWindShelter, directionalExposure(h.windDir, site.exposureBearing, site.exposureHalfAngle, site.minWindShelter))
      : directionalExposure(h.windDir, site.exposureBearing, site.exposureHalfAngle, site.minWindShelter);

    const seaDir = h.ecmwfWaveDir ?? h.waveDir ?? h.swellDir;
    const swellExp = site.openOcean
      ? Math.max(site.minSwellDiffraction, directionalExposure(seaDir, site.exposureBearing, site.exposureHalfAngle, site.minSwellDiffraction))
      : directionalExposure(seaDir, site.exposureBearing, site.exposureHalfAngle, site.minSwellDiffraction);

    const windWaveExp = site.openOcean
      ? windExp
      : directionalExposure(h.windWaveDir ?? h.windDir, site.exposureBearing, site.exposureHalfAngle, site.minWindShelter);

    // ── 1. BOAT SEA COMFORT & SAFETY (0..100, MetService/SwellMap calibrated) ──
    const windKt = h.windSpeedKt ?? 0;
    const gustKt = h.windGustKt ?? windKt;
    // Extra punch when gusts spike significantly above sustained wind
    const gustExcess = Math.max(0, gustKt - windKt * 1.30);
    const effWindKt = (windKt * 0.74 + gustKt * 0.26 + gustExcess * 0.16) * windExp;
    const effGustKt = gustKt * windExp;

    // Trailer-boat wind penalty: glassy <7 kt (0-12), good 8-10 kt (14-22), marginal 11-13 kt (26-36), bad >=15 kt (48+)
    const windPenalty = clamp(Math.pow(effWindKt / (13.8 * windScale), 1.80) * 38, 0, 82);

    // Combined total sea height (ECMWF WAM / MFWAM) with period-aware boat ride factor:
    // Boats easily ride smooth 9-12s rolling swell with low chop, while steep 5-7s seas pound hard.
    const totalSeaM = Math.max(h.ecmwfWaveHeight ?? 0, h.mfwamWaveHeight ?? 0, h.waveHeight ?? 0);
    const effChopM = (h.windWaveHeight ?? 0) * windWaveExp;
    const seaPeriod = h.ecmwfWavePeriod ?? h.wavePeriod ?? h.swellPeriod ?? 8;
    const periodRideFactor = (seaPeriod >= 9.0 && effChopM < 0.35)
      ? 0.78
      : (seaPeriod <= 6.5 ? 1.14 : 1.0);

    const effSeaM = totalSeaM * swellExp;
    const effBoatSeaM = effSeaM * periodRideFactor;
    const seaPenalty = clamp(Math.pow(Math.max(0, effBoatSeaM - 0.35) / (1.35 * swellScale), 1.55) * 32, 0, 58);

    // Short-period steep chop hammers a boat
    const wwT = h.windWavePeriod ?? 4.5;
    const steep = waveSteepness(effChopM, wwT);
    const chopPenalty = clamp(Math.max(0, effChopM - 0.35) * 18 + Math.max(0, (steep - 0.016) * 280), 0, 42);

    // Avoid double-counting when total sea IS wind-wave chop, while still penalizing both
    const combinedWavePenalty = Math.max(seaPenalty, chopPenalty) + Math.min(seaPenalty, chopPenalty) * 0.35;

    // Cook Strait Rip / Wind-or-Wave Opposing Current steepening:
    // Short wind-waves & active wind steepen sharply against opposing tides; smooth 10s groundswell with
    // zero chop barely steepens until current is very strong.
    const curKt = h.currentSpeedKt ?? 0;
    const oppForDir = dir => {
      if (h.currentDir === null || dir === null || dir === undefined) return 0;
      const waveTowards = (dir + 180) % 360;
      const oppAngle = angleDiff(waveTowards, h.currentDir);
      return oppAngle > 105 ? (oppAngle - 105) / 75 : 0;
    };
    const chopOpp  = oppForDir(h.windWaveDir ?? h.windDir);
    const swellOpp = oppForDir(seaDir ?? h.windDir);
    const opposingFactor = Math.max(chopOpp, swellOpp);
    const ripEnergy = Math.max(
      chopOpp  * Math.max(effChopM * 1.4, Math.max(0, effWindKt - 9) * 0.09),
      swellOpp * totalSeaM * (seaPeriod <= 7.5 ? 0.75 : 0.26)
    );
    const ripPenalty = clamp(
      Math.max(0, curKt - 0.5) * ripEnergy * 11,
      0,
      20
    );

    let seaComfort = clamp(
      Math.round(100 - (windPenalty + combinedWavePenalty + ripPenalty)),
      0,
      100
    );

    // MetService / SwellMap-aligned small-boat safety ceilings:
    // Keeps 8-9 kt calm-swell windows in Good (68-74), 10-12 kt in Marginal (50-62), >=14 kt Rough.
    let safetyCap = 100;
    if (effWindKt >= 22 * windScale || effGustKt >= 30 * windScale) {
      safetyCap = Math.min(safetyCap, 14);
    } else if (effWindKt >= 17.5 * windScale || effGustKt >= 25 * windScale) {
      safetyCap = Math.min(safetyCap, 24);
    } else if (effWindKt >= 14.5 * windScale || effGustKt >= 21 * windScale) {
      safetyCap = Math.min(safetyCap, 36);
    } else if (effWindKt >= 12.5 * windScale || effGustKt >= 18 * windScale) {
      safetyCap = Math.min(safetyCap, 48);
    } else if (effWindKt >= 10.5 * windScale) {
      safetyCap = Math.min(safetyCap, 58);
    } else if (effWindKt >= 9.2 * windScale) {
      safetyCap = Math.min(safetyCap, 70);
    }

    if (effBoatSeaM >= 2.2 * swellScale || effChopM >= 1.6 * swellScale) {
      safetyCap = Math.min(safetyCap, 26);
    } else if (effBoatSeaM >= 1.7 * swellScale || effChopM >= 1.2 * swellScale) {
      safetyCap = Math.min(safetyCap, 44);
    } else if (effBoatSeaM >= 1.35 * swellScale || effChopM >= 0.95 * swellScale) {
      safetyCap = Math.min(safetyCap, 58);
    } else if (effBoatSeaM >= 1.05 * swellScale) {
      safetyCap = Math.min(safetyCap, 72);
    }

    seaComfort = Math.min(seaComfort, safetyCap);

    // ── 2. FISHING & DRIFT CONDITIONS (0..100) ────────────────────────────
    // Bottom-holding drift penalty: strong Cook Strait current requires heavy sinkers/drift adjustments,
    // without turning a safe glassy morning into "Rough".
    const curOver = Math.max(0, curKt - (maxCurKt * 0.75));
    const currentDriftPenalty = clamp(Math.pow(curOver / (maxCurKt * 0.85), 1.35) * 18, 0, 32);
    const windDriftPenalty = clamp(Math.max(0, effWindKt - 9) * 1.8, 0, 26);

    // Tide movement bonus/penalty: gentle moving tide improves bite; dead slack slight dip
    const tideBonus = (tideState !== 'slack' && curKt >= 0.25 && curKt <= maxCurKt) ? 6 : 0;
    const slackPenalty = (tideState === 'slack' && curKt < 0.15) ? 5 : 0;

    // Barometric pressure & 6h trend
    let pressurePenalty = 0;
    let pressureBonus = 0;
    if (pressureTrend6h <= -3.5) {
      pressurePenalty = clamp(Math.abs(pressureTrend6h + 2) * 4.5, 0, 20);
    } else if (h.pressureHpa !== null && h.pressureHpa < 1002) {
      pressurePenalty = clamp((1002 - h.pressureHpa) * 1.1, 0, 14);
    } else if (h.pressureHpa !== null && h.pressureHpa >= 1012 && Math.abs(pressureTrend6h) <= 2.5) {
      pressureBonus = 4;
    }

    // Active rain squalls on the boat (not historical runoff!)
    const squallPenalty = clamp(Math.max(0, (h.siteRainMm ?? 0) - 0.3) * 7, 0, 20);

    const fishability = clamp(
      Math.round(92 - (currentDriftPenalty + windDriftPenalty + slackPenalty + pressurePenalty + squallPenalty) + tideBonus + pressureBonus),
      0,
      100
    );

    // ── SAFETY-FIRST OVERALL FISHING SCORE ────────────────────────────────
    // Sea safety dominates overall boating/fishing score; fast drift nudges score down gently
    // rather than collapsing a glassy boating window into "Rough".
    const weighted = seaComfort * 0.76 + fishability * 0.24;
    const bottleneck = Math.min(seaComfort, fishability);
    let overall = Math.round(bottleneck * 0.45 + weighted * 0.55);
    // Never let good tide/barometer pull a rough sea above its safety ceiling
    overall = Math.min(overall, seaComfort + (seaComfort < 45 ? 0 : 4));
    overall = clamp(overall, 0, 100);

    const rating = scoreRating(overall);
    const boatingRating10 = clamp(Math.round(overall / 10), 1, 10);
    const driftLabel = curKt < 0.6
      ? 'Light drift'
      : curKt < maxCurKt * 0.85
        ? 'Ideal fishing flow'
        : curKt < maxCurKt * 1.15
          ? 'Fast drift (heavy sinkers)'
          : 'Ripping current';

    const factors = [
      { key: 'wind',    label: `Wind & gusts (${site.openOcean ? 'open Cook Strait' : windShelterLabel(h.windDir, site)})`, penalty: +windPenalty.toFixed(1) },
      { key: 'swell',   label: `Combined sea height (${totalSeaM.toFixed(1)} m total)`,         penalty: +seaPenalty.toFixed(1) },
      { key: 'chop',    label: `Short-period boat chop (${(h.windWaveHeight ?? 0).toFixed(1)} m)`, penalty: +chopPenalty.toFixed(1) },
      { key: 'rip',     label: opposingFactor > 0.3 ? 'Wind/wave opposing tide (rip)' : 'Rip / overfalls', penalty: +ripPenalty.toFixed(1) },
      { key: 'drift',   label: `Bottom-holding drift (${curKt.toFixed(1)} kt current)`,         penalty: +(currentDriftPenalty + windDriftPenalty).toFixed(1) },
    ];
    if (pressurePenalty >= 1) {
      factors.push({ key: 'pressure', label: `Falling / low barometer (${Math.round(h.pressureHpa ?? 1013)} hPa, ${pressureTrend6h >= 0 ? '+' : ''}${pressureTrend6h} /6h)`, penalty: +pressurePenalty.toFixed(1) });
    }
    if (squallPenalty >= 1) {
      factors.push({ key: 'squall', label: `Active rain on water (${(h.siteRainMm ?? 0).toFixed(1)} mm/h)`, penalty: +squallPenalty.toFixed(1) });
    }
    if (tideBonus > 0) {
      factors.push({ key: 'tide', label: `Moving ${tideState} tide (good bite flow)`, penalty: -tideBonus });
    }

    return {
      ...h,
      rainLoadMm: 0,
      rain24h: 0,
      rain72h: 0,
      rain7d: 0,
      windExposure: +windExp.toFixed(2),
      swellExposure: +swellExp.toFixed(2),
      waveSteepness: +steep.toFixed(4),
      opposingCurrentFactor: +opposingFactor.toFixed(2),
      pressureTrend6h,
      tideRateMPerHr,
      tideState,
      driftLabel,
      scores: {
        overall,
        calm: seaComfort,
        vis: fishability,
        boatingRating10,
        safetyCap,
        rating,
        visEst: { label: driftLabel, band: `${tideState} tide`, min: 0, max: 0 },
        penalties: {
          windChop: +windPenalty.toFixed(1),
          windWave: +chopPenalty.toFixed(1),
          swellSurge: +seaPenalty.toFixed(1),
          current: +ripPenalty.toFixed(1),
          drift: +(currentDriftPenalty + windDriftPenalty).toFixed(1),
          pressure: +pressurePenalty.toFixed(1),
          squall: +squallPenalty.toFixed(1),
          swellStir: 0,
          rainRunoff: 0,
        },
        factors: factors.sort((a, b) => b.penalty - a.penalty),
        summary: buildFishingSummary(h, site, {
          overall, seaComfort, fishability, boatingRating10, totalSeaM, opposingFactor, tideState, driftLabel, pressureTrend6h,
        }),
      },
    };
  });

  // Best sustained 3-hour daylight fishing windows (05:00–19:00 local — includes dawn bite!)
  // Requiring a 3-hour rolling window prevents an isolated 1-hour lull between gales
  // from falsely rating an unsafe boating day as "Good".
  const nowDateKey = scoredHours[dataset.nowIdx]?.dateKey;
  const daysMap = new Map();
  scoredHours.forEach((h, idx) => {
    if (!h.scores || h.dateKey < nowDateKey) return;
    if (h.localHour < 5 || h.localHour > 19) return;
    if (!daysMap.has(h.dateKey)) {
      daysMap.set(h.dateKey, { dateKey: h.dateKey, hours: [] });
    }
    daysMap.get(h.dateKey).hours.push({ hour: h, idx });
  });

  const dailyWindows = [...daysMap.values()].map(d => {
    let bestPos = 0;
    let bestTripScore = -1;
    let sumOverall = 0, sumCalm = 0, sumVis = 0;

    for (let i = 0; i < d.hours.length; i++) {
      const item = d.hours[i];
      sumOverall += item.hour.scores.overall;
      sumCalm    += item.hour.scores.calm;
      sumVis     += item.hour.scores.vis;

      // 3-hour sustained trip window around hour i
      const wStart = Math.max(0, i - 1);
      const wEnd   = Math.min(d.hours.length - 1, i + 1);
      let wMin = 100, wSum = 0, wCnt = 0;
      for (let j = wStart; j <= wEnd; j++) {
        const s = d.hours[j].hour.scores.overall;
        if (s < wMin) wMin = s;
        wSum += s;
        wCnt++;
      }
      const wAvg = wSum / (wCnt || 1);
      const tripScore = Math.min(wMin + 8, Math.round(wMin * 0.65 + wAvg * 0.35));

      if (
        tripScore > bestTripScore ||
        (tripScore === bestTripScore && item.hour.scores.overall > d.hours[bestPos].hour.scores.overall)
      ) {
        bestTripScore = tripScore;
        bestPos = i;
      }
    }

    const best = d.hours[bestPos];
    const n = d.hours.length || 1;
    const threshold = Math.max(45, bestTripScore - 8);
    let startPos = bestPos, endPos = bestPos;
    while (startPos > 0 && d.hours[startPos - 1].hour.scores.overall >= threshold) startPos--;
    while (endPos < d.hours.length - 1 && d.hours[endPos + 1].hour.scores.overall >= threshold) endPos++;

    return {
      dateKey: d.dateKey,
      bestIdx: best.idx,
      bestHour: best.hour,
      windowScore: clamp(bestTripScore, 0, 100),
      windowStart: d.hours[startPos].hour.localHour,
      windowEnd: d.hours[endPos].hour.localHour,
      avgOverall: Math.round(sumOverall / n),
      avgCalm: Math.round(sumCalm / n),
      avgVis: Math.round(sumVis / n),
    };
  });

  return {
    ...dataset,
    scoredHours,
    dailyWindows,
  };
}

function buildFishingSummary(h, site, ctx) {
  const parts = [];
  const wKt = Math.round(h.windSpeedKt ?? 0);
  const gKt = Math.round(h.windGustKt ?? wKt);
  const wDir = bearingToCompass(h.windDir);
  const waveM = (ctx.totalSeaM ?? h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);

  if (ctx.seaComfort >= 68) {
    parts.push(`Comfortable boating (${wKt} kt ${wDir}, gust ${gKt} kt, ${waveM} m sea)`);
  } else if (ctx.seaComfort >= 45) {
    parts.push(`Lumpy / marginal boat conditions (${wKt} kt ${wDir}, gust ${gKt} kt, ${waveM} m sea)`);
  } else {
    parts.push(`Rough / unsafe Cook Strait boating (${wKt} kt ${wDir} gusting ${gKt} kt, ${waveM} m sea)`);
  }

  if (ctx.opposingFactor > 0.35 && (h.currentSpeedKt ?? 0) >= 0.7) {
    parts.push(`wind/waves opposing ${h.currentSpeedKt.toFixed(1)} kt current (steep rip)`);
  } else {
    parts.push(`${ctx.driftLabel.toLowerCase()} (${(h.currentSpeedKt ?? 0).toFixed(1)} kt, ${ctx.tideState} tide)`);
  }

  if (ctx.pressureTrend6h <= -3.5) {
    parts.push(`barometer dropping fast (${Math.round(h.pressureHpa ?? 1013)} hPa)`);
  } else if (h.pressureHpa !== null) {
    parts.push(`steady ${Math.round(h.pressureHpa)} hPa`);
  }

  return parts.join(' · ') + '.';
}
