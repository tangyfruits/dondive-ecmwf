#!/usr/bin/env node
/**
 * Daily Discord notifier for DonDive ECMWF (Diving + Cook Strait Boat Fishing).
 *
 * Reuses the exact production JS modules (js/sites.js, js/ecmwf.js, js/scoring.js)
 * plus local GWRC & SwellMap/MetService snapshots so Discord alerts match the
 * live web dashboard 1-to-1.
 *
 * Usage:
 *   node tools/notify_discord.mjs --only-when-good
 *   node tools/notify_discord.mjs --always --days 5 --threshold 65
 *   node tools/notify_discord.mjs --dry-run
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dns from 'node:dns';

// Prefer IPv4 for fast, reliable Open-Meteo fetches on Linux runners
dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Intercept browser-relative snapshot fetches so js/gwrc.js reads data/gwrc-latest.json
// cleanly in Node.js without needing DOMParser.
const origFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const urlStr = typeof input === 'string' ? input : input?.url || '';
  if (urlStr.startsWith('./data/') || urlStr.startsWith('data/')) {
    const cleanRel = urlStr.split('?')[0].replace(/^\.\//, '');
    const fullPath = path.join(ROOT, cleanRel);
    try {
      const content = await fs.readFile(fullPath, 'utf-8');
      return new Response(content, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  }
  return origFetch(input, init);
};

// Dynamic imports after fetch shim is installed
const { SITES, FISHING_SITES } = await import('../js/sites.js');
const { fetchSiteDataset } = await import('../js/ecmwf.js');
const { scoreDataset, bearingToCompass } = await import('../js/scoring.js');
const { getBenchmarkForDay, formatRating10 } = await import('../js/benchmarks.js');

const SITE_BASE_URL = 'https://tangyfruits.github.io/dondive-ecmwf/';

function parseArgs(argv) {
  const opts = {
    threshold: 65,
    days: 4,
    onlyWhenGood: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only-when-good') opts.onlyWhenGood = true;
    else if (a === '--always') opts.onlyWhenGood = false;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--threshold' && argv[i + 1]) opts.threshold = Number(argv[++i]) || 65;
    else if (a === '--days' && argv[i + 1]) opts.days = Number(argv[++i]) || 4;
  }
  return opts;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDayShort(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[dt.getUTCDay()]} ${d} ${months[m - 1]}`;
}

function ratingWord(score) {
  if (score >= 80) return 'Epic';
  if (score >= 65) return 'Good';
  if (score >= 45) return 'Marginal';
  return 'Rough';
}

function formatBenchTag(benchmarks, siteId, dateKey, mode) {
  const bm = getBenchmarkForDay(benchmarks, siteId, dateKey, mode);
  if (!bm) return '';
  const parts = [];
  if (bm.swellmap) parts.push(`SM ${formatRating10(bm.swellmap.rating)}`);
  if (bm.metservice) parts.push(`MS ${formatRating10(bm.metservice.rating)}/10`);
  return parts.length ? ` · ${parts.join(' · ')}` : '';
}

async function loadLocalBenchmarks() {
  try {
    const raw = await fs.readFile(path.join(ROOT, 'data', 'benchmarks-latest.json'), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function evaluateGroup(sites, mode, opts, benchmarks) {
  const goodHits = [];
  let bestFallback = null;

  for (const site of sites) {
    try {
      const ds = await fetchSiteDataset(site, { forceRefresh: true });
      const scored = scoreDataset(ds);
      const upcoming = scored.dailyWindows.slice(0, opts.days);

      for (const dw of upcoming) {
        const h = dw.bestHour;
        const sc = h.scores;
        const score = mode === 'fishing' && dw.windowScore !== undefined ? dw.windowScore : sc.overall;
        const seaM = Math.max(h.ecmwfWaveHeight ?? 0, h.mfwamWaveHeight ?? 0, h.waveHeight ?? 0);
        const slot = dw.windowStart === dw.windowEnd
          ? `${pad2(dw.windowStart)}:00`
          : `${pad2(dw.windowStart)}:00–${pad2(dw.windowEnd)}:00`;
        const benchTag = formatBenchTag(benchmarks, site.id, dw.dateKey, mode);

        const rec = {
          dateKey: dw.dateKey,
          dayLabel: formatDayShort(dw.dateKey),
          siteName: site.name,
          siteId: site.id,
          score,
          rating: ratingWord(score),
          slot,
          windKt: Math.round(h.windSpeedKt ?? 0),
          gustKt: Math.round(h.windGustKt ?? h.windSpeedKt ?? 0),
          windDir: bearingToCompass(h.windDir),
          seaM: seaM.toFixed(1),
          calm: sc.calm,
          vis: sc.vis,
          visLabel: sc.visEst?.band || '',
          curKt: (h.currentSpeedKt ?? 0).toFixed(1),
          benchTag,
        };

        if (!bestFallback || rec.score > bestFallback.score) {
          bestFallback = rec;
        }
        if (score >= opts.threshold) {
          goodHits.push(rec);
        }
      }
    } catch (err) {
      console.error(`[warn] Failed to evaluate ${site.id}: ${err.message}`);
    }
  }

  // Sort chronologically, then highest score first
  goodHits.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || b.score - a.score);
  return { goodHits, bestFallback };
}

function formatFishingLine(r) {
  const icon = r.score >= 80 ? '🟢' : '🔵';
  return `${icon} **${r.dayLabel} — ${r.siteName}**: **${r.score}** (${r.rating} · ${r.slot}) · ${r.windKt}g${r.gustKt}kt ${r.windDir}, ${r.seaM}m sea, ${r.curKt}kt drift${r.benchTag}`;
}

function formatDivingLine(r) {
  const icon = r.score >= 80 ? '🟢' : '🔵';
  const visPart = r.visLabel ? ` (${r.visLabel})` : '';
  return `${icon} **${r.dayLabel} — ${r.siteName}**: **${r.score}** (${r.rating} · ${r.slot}) · Calm ${r.calm}, Vis ${r.vis}${visPart} · ${r.windKt}kt ${r.windDir}, ${r.seaM}m${r.benchTag}`;
}

function clampFieldValue(lines, fallback) {
  if (!lines.length) return fallback;
  let out = '';
  for (const line of lines) {
    const next = out ? `${out}\n${line}` : line;
    if (next.length > 980) {
      out += `\n…and ${lines.length - out.split('\n').length} more windows`;
      break;
    }
    out = next;
  }
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const benchmarks = await loadLocalBenchmarks();

  console.log(`Evaluating 4 fishing marks & 5 diving sites (next ${opts.days} days, threshold >= ${opts.threshold})...`);
  const [fishing, diving] = await Promise.all([
    evaluateGroup(FISHING_SITES, 'fishing', opts, benchmarks),
    evaluateGroup(SITES, 'diving', opts, benchmarks),
  ]);

  const totalGood = fishing.goodHits.length + diving.goodHits.length;
  const maxScore = Math.max(
    fishing.bestFallback?.score ?? 0,
    diving.bestFallback?.score ?? 0,
  );

  console.log(`Found ${fishing.goodHits.length} good fishing windows and ${diving.goodHits.length} good diving windows.`);

  if (opts.onlyWhenGood && totalGood === 0) {
    console.log('No Good+ windows in the next few days (--only-when-good set). Skipping Discord notification.');
    return;
  }

  const nzDate = new Date().toLocaleDateString('en-NZ', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Pacific/Auckland',
  });

  let title;
  let color;
  if (totalGood === 0) {
    title = `🌊 DonDive Daily Check (${nzDate}) — No Good Windows Yet`;
    color = 0xf59e0b; // amber
  } else if (maxScore >= 80) {
    title = `🌊 DonDive Alert (${nzDate}) — Prime Conditions Ahead!`;
    color = 0x2dd4bf; // emerald/teal
  } else {
    title = `🌊 DonDive Alert (${nzDate}) — Good Windows Ahead`;
    color = 0x38bdf8; // sky blue
  }

  const fishFallback = fishing.bestFallback
    ? `No Good (≥${opts.threshold}) Cook Strait boating windows in the next ${opts.days} days.\nBest upcoming: **${fishing.bestFallback.dayLabel} — ${fishing.bestFallback.siteName}** (${fishing.bestFallback.score} ${fishing.bestFallback.rating}, ${fishing.bestFallback.windKt}kt, ${fishing.bestFallback.seaM}m sea).`
    : 'No fishing forecast data available.';

  const diveFallback = diving.bestFallback
    ? `No Good (≥${opts.threshold}) diving windows in the next ${opts.days} days.\nBest upcoming: **${diving.bestFallback.dayLabel} — ${diving.bestFallback.siteName}** (${diving.bestFallback.score} ${diving.bestFallback.rating}, Calm ${diving.bestFallback.calm}, Vis ${diving.bestFallback.vis}).`
    : 'No diving forecast data available.';

  const payload = {
    username: 'DonDive Forecast',
    embeds: [
      {
        title,
        url: SITE_BASE_URL,
        color,
        description: `Next **${opts.days} days** across Wellington & Cook Strait (threshold **≥ ${opts.threshold}/100** · SwellMap \`SM\` & MetService \`MS\` included).`,
        fields: [
          {
            name: `🚤 Boat Fishing (${fishing.goodHits.length} Good window${fishing.goodHits.length === 1 ? '' : 's'})`,
            value: clampFieldValue(fishing.goodHits.map(formatFishingLine), fishFallback),
            inline: false,
          },
          {
            name: `🤿 Diving (${diving.goodHits.length} Good window${diving.goodHits.length === 1 ? '' : 's'})`,
            value: clampFieldValue(diving.goodHits.map(formatDivingLine), diveFallback),
            inline: false,
          },
          {
            name: '🔗 Live Forecasts',
            value: `[Boat Fishing](${SITE_BASE_URL}?mode=fishing) · [Diving](${SITE_BASE_URL}) · [中文版 (Fishing)](${SITE_BASE_URL}?mode=fishing&lang=zh) · [中文版 (Diving)](${SITE_BASE_URL}?lang=zh)`,
            inline: false,
          },
        ],
        footer: {
          text: 'DonDive ECMWF 9 km + GWRC Live Gauges · Always verify official MetService marine warnings before heading out.',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  if (opts.dryRun) {
    console.log('\n--- DRY RUN DISCORD PAYLOAD ---');
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error('Missing DISCORD_WEBHOOK_URL environment variable.');
    process.exit(1);
  }

  const res = await origFetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error(`Discord webhook POST failed (HTTP ${res.status}): ${errBody.slice(0, 300)}`);
    process.exit(1);
  }

  console.log(`Discord notification sent successfully (HTTP ${res.status}).`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
