/**
 * Internationalization (EN / 简体中文) & plain-language translator
 * for both Diving (潜水) and Boat Fishing (海钓) modes.
 */

const LANG_KEY = 'dondive_ecmwf_lang_v1';
const MODE_KEY = 'dondive_ecmwf_mode_v1';

export function getInitialLang() {
  try {
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'zh' || param === 'en') {
      localStorage.setItem(LANG_KEY, param);
      return param;
    }
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveLang(lang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
}

export function getInitialMode() {
  try {
    const param = new URLSearchParams(window.location.search).get('mode');
    if (param === 'fishing' || param === 'diving') {
      localStorage.setItem(MODE_KEY, param);
      return param;
    }
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'fishing' || saved === 'diving') return saved;
  } catch {}
  return 'diving';
}

export function saveMode(mode) {
  try { localStorage.setItem(MODE_KEY, mode); } catch {}
}

export const SITE_NAMES_ZH = {
  // Diving sites
  pencarrow:      { name: '彭卡罗灯塔', region: '惠灵顿港入口东侧' },
  taputeranga:    { name: '岛湾 (Island Bay)', region: '惠灵顿南海岸' },
  'breaker-bay':  { name: '断浪湾 (Breaker Bay)', region: '惠灵顿港入口西侧' },
  tora:           { name: '托拉海岸 (Tora)', region: '怀拉拉帕南岸' },
  makara:         { name: '马卡拉 (Makara)', region: '惠灵顿西海岸' },
  // Fishing marks
  '78m-rise':     { name: '78米暗礁 (78m Rise)', region: '库克海峡外海 · 水深约 78–110 米' },
  'hunter-bank':  { name: '亨特浅滩 (Hunter Bank)', region: '卡皮蒂与马纳岛之间 · 15–80 米' },
  'karori-light': { name: '卡罗里灯塔 (Karori Light)', region: '惠灵顿西南角 · 急流区' },
  'makara-fish':  { name: '马卡拉海域 (Makara)', region: '惠灵顿西海岸 · 10–50 米' },
};

export const SITE_NOTES_ZH = {
  pencarrow:      '位于惠灵顿港入口东侧。吹东北风或东风时岸边较平静；吹南风、西南风或下过大雨后河水冲出海口时，风浪会变大、海水会变浑。',
  taputeranga:    '惠灵顿经典潜水点。吹北风时岸边有山挡风、海面很平；吹南风或连续下雨后，浪大且水容易变浑。',
  'breaker-bay':  '靠近惠灵顿港入口西侧。西北风时有遮挡，但大雨过后港内河水流出容易影响能见度。',
  tora:           '东海岸礁石区。吹西风或西北风、且连晴几天没下大雨时，水最清、最适合潜水。',
  makara:         '面朝西北方向，与南海岸正好相反。南风把南海岸吹乱时，这里反而常常风平浪静，注意潮汐水流即可。',
  '78m-rise':     '位于马纳岛西北外海的深水暗礁（约 78–110 米），盛产石斑（Hapuka）、红鲷、蓝鳕与国王鱼。外海完全无遮挡，需要风小浪平且水流不过急才容易沉底作钓。',
  'hunter-bank':  '位于卡皮蒂岛与马纳岛之间的著名海底浅滩（从 80 米骤升至 15 米），国王鱼与红鲷常聚。浅滩顶上水流急，顶风顶流时浪会突然变陡，务必注意安全。',
  'karori-light': '惠灵顿西南角外海礁石区，鱼群丰富，但以“卡罗里急流”闻名。只要风向和潮汐水流对着顶，海面很容易起陡浪，尽量挑风平流缓时段去。',
  'makara-fish':  '马卡拉海岸与 Boom Rock 一带。吹南风或东南风时这里有遮挡，比外海和南岸稳得多；吹西北风或西风时风浪会迅速变大。',
};

const COMPASS_ZH = ['北','北东北','东北','东东北','东','东东南','东南','南东南','南','南西南','西南','西西南','西','西西北','西北','北西北'];
const COMPASS_EN = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const DAYS_ZH    = ['周日','周一','周二','周三','周四','周五','周六'];
const DAYS_EN    = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTHS_EN  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function compassLabel(deg, lang = 'en') {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '—';
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return lang === 'zh' ? COMPASS_ZH[idx] : COMPASS_EN[idx];
}

export function formatShortDateLocalized(dateKey, lang = 'en') {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (lang === 'zh') return `${m}月${d}日 ${DAYS_ZH[dt.getUTCDay()]}`;
  return `${DAYS_EN[dt.getUTCDay()]} ${d} ${MONTHS_EN[m - 1]}`;
}

export function formatDayLabelLocalized(dateKey, lang = 'en') {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (lang === 'zh') return `${DAYS_ZH[dt.getUTCDay()]} ${d}日`;
  return `${DAYS_EN[dt.getUTCDay()]} ${d}`;
}

export function getSiteDisplay(site, lang = 'en') {
  if (lang === 'zh' && SITE_NAMES_ZH[site.id]) {
    return {
      name: SITE_NAMES_ZH[site.id].name,
      region: SITE_NAMES_ZH[site.id].region,
      notes: SITE_NOTES_ZH[site.id] || site.notes || '',
    };
  }
  return { name: site.name, region: site.region, notes: site.notes || '' };
}

export function verdictInfo(score, lang = 'en', mode = 'diving') {
  if (mode === 'fishing') {
    if (lang === 'zh') {
      if (score >= 80) return { badge: '非常适合出海钓鱼', short: '很好', color: 'var(--rating-epic)' };
      if (score >= 65) return { badge: '适合出海钓鱼',     short: '适合', color: 'var(--rating-good)' };
      if (score >= 45) return { badge: '海况一般，注意安全', short: '一般', color: 'var(--rating-marginal)' };
      return                  { badge: '风浪太大，不宜出海', short: '不宜', color: 'var(--rating-poor)' };
    }
    if (score >= 80) return { badge: 'Prime Boat Fishing', short: 'Epic',     color: 'var(--rating-epic)' };
    if (score >= 65) return { badge: 'Good to Fish',       short: 'Good',     color: 'var(--rating-good)' };
    if (score >= 45) return { badge: 'Lumpy — Caution',    short: 'Marginal', color: 'var(--rating-marginal)' };
    return                  { badge: 'Stay Ashore',        short: 'Rough',    color: 'var(--rating-poor)' };
  }
  if (lang === 'zh') {
    if (score >= 80) return { badge: '非常适合潜水', short: '很好', color: 'var(--rating-epic)' };
    if (score >= 65) return { badge: '适合潜水',     short: '适合', color: 'var(--rating-good)' };
    if (score >= 45) return { badge: '一般，需谨慎', short: '一般', color: 'var(--rating-marginal)' };
    return                  { badge: '不建议下水',   short: '不宜', color: 'var(--rating-poor)' };
  }
  if (score >= 80) return { badge: 'Great for Diving', short: 'Epic',     color: 'var(--rating-epic)' };
  if (score >= 65) return { badge: 'Good to Dive',     short: 'Good',     color: 'var(--rating-good)' };
  if (score >= 45) return { badge: 'Marginal — Check', short: 'Marginal', color: 'var(--rating-marginal)' };
  return                  { badge: 'Not Recommended',  short: 'Poor',     color: 'var(--rating-poor)' };
}

export function plainCalmLabelZh(calmScore) {
  if (calmScore >= 80) return '风平浪静';
  if (calmScore >= 65) return '海面较稳';
  if (calmScore >= 45) return '有点风浪';
  return '风浪较大';
}

export function plainBoatSeaZh(seaScore) {
  if (seaScore >= 80) return '海面很稳';
  if (seaScore >= 65) return '开船舒适';
  if (seaScore >= 45) return '船会较晃';
  return '太颠太险';
}

export function plainFishabilityZh(score) {
  if (score >= 80) return '非常好钓';
  if (score >= 65) return '适合下钩';
  if (score >= 45) return '飘船较快';
  return '很难沉底';
}

export function plainVisLabelZh(visScore) {
  if (visScore >= 85) return { range: '约 10–15 米', compact: '10–15米', desc: '非常清澈' };
  if (visScore >= 70) return { range: '约 6–10 米',  compact: '6–10米',  desc: '比较清澈' };
  if (visScore >= 52) return { range: '约 3–6 米',   compact: '3–6米',   desc: '清晰度一般' };
  if (visScore >= 32) return { range: '约 1.5–3 米', compact: '1.5–3米', desc: '水比较浑' };
  return                     { range: '不到 1.5 米', compact: '<1.5米',  desc: '水很浑浊' };
}

export function plainWindStrengthZh(kt) {
  if (kt === null || kt === undefined) return '—';
  if (kt < 6)  return '微风';
  if (kt < 12) return '轻风';
  if (kt < 18) return '中等风';
  if (kt < 25) return '较大风';
  return '强风';
}

export function plainShelterZh(windDir, exposureBearing, openOcean = false) {
  if (openOcean) return '外海无遮挡';
  if (windDir === null || windDir === undefined) return '';
  const diff = Math.abs(((windDir - exposureBearing) % 360 + 540) % 360 - 180);
  if (diff >= 130) return '岸边挡风、较平';
  if (diff >= 75)  return '侧风';
  return '迎风、浪易碎';
}

export function plainWaveFeelZh(waveM, swellM) {
  const h = Math.max(waveM ?? 0, swellM ?? 0);
  if (h < 0.7) return '浪很小，很稳';
  if (h < 1.3) return '小浪，正常可去';
  if (h < 1.9) return '浪偏大，船体较晃';
  return '大浪，不太安全';
}

export function plainCurrentFeelZh(curKt) {
  if (curKt === null || curKt === undefined) return '水流平稳';
  if (curKt < 0.5) return '水流很缓';
  if (curKt < 1.1) return '水流适中';
  if (curKt < 1.7) return '水流较急';
  return '急流（难沉底）';
}

export function plainTideZh(tideState) {
  if (tideState === 'rising')  return '涨潮中';
  if (tideState === 'falling') return '退潮中';
  return '平潮转流';
}

export function plainTideEn(tideState) {
  if (tideState === 'rising')  return 'Rising tide';
  if (tideState === 'falling') return 'Falling tide';
  return 'Slack tide';
}

export function plainPressureZh(hpa, trend6h) {
  if (hpa === null || hpa === undefined) return '气压正常';
  if (trend6h <= -3.5) return `${Math.round(hpa)} hPa 气压骤降（注意变天）`;
  if (trend6h >= 3.0)  return `${Math.round(hpa)} hPa 气压回升`;
  if (hpa >= 1015)     return `${Math.round(hpa)} hPa 高压平稳`;
  return `${Math.round(hpa)} hPa 气压平稳`;
}

export function buildChineseSummary(h, site, sc) {
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const visZh  = plainVisLabelZh(sc.vis);
  const shelter = plainShelterZh(h.windDir, site.exposureBearing, site.openOcean);

  const seaPart = sc.calm >= 72
    ? `海面平稳（${plainWindStrengthZh(windKt)}，${shelter}，浪高约 ${waveM} 米）`
    : sc.calm >= 50
      ? `海面略有晃动（${plainWindStrengthZh(windKt)}，浪高约 ${waveM} 米）`
      : `海面风浪偏大（${plainWindStrengthZh(windKt)}，浪高约 ${waveM} 米，水下容易摇晃）`;

  let waterPart;
  if (sc.vis >= 70) {
    waterPart = `海水${visZh.desc}（能见度${visZh.range}）`;
  } else if (h.rain72h >= 12 || (h.riverPulseIndex ?? 0) >= 0.35) {
    waterPart = `近期降雨或河水流入让水有点浑（能见度${visZh.range}）`;
  } else if (sc.vis < 55) {
    waterPart = `前两天有大浪把海底搅浑了，水还没完全清（能见度${visZh.range}）`;
  } else {
    waterPart = `海水${visZh.desc}（能见度${visZh.range}）`;
  }

  const advice = sc.overall >= 78
    ? '非常适合下水。'
    : sc.overall >= 65
      ? '整体不错，可以安排下水。'
      : sc.overall >= 45
        ? '条件一般，下水前建议再看看实景监控。'
        : '不太适合潜水，建议改天再去。';

  return `${seaPart}；${waterPart}。${advice}`;
}

export function buildChineseFishingSummary(h, site, sc) {
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const curKt  = (h.currentSpeedKt ?? 0).toFixed(1);

  const boatPart = sc.calm >= 72
    ? `海面很稳（${plainWindStrengthZh(windKt)} ${windKt} 节，浪高约 ${waveM} 米）`
    : sc.calm >= 50
      ? `有一定风浪（${plainWindStrengthZh(windKt)} ${windKt} 节，浪高约 ${waveM} 米，船会晃）`
      : `风浪太大（${plainWindStrengthZh(windKt)} ${windKt} 节，浪高约 ${waveM} 米）`;

  const ripPart = (h.opposingCurrentFactor ?? 0) > 0.35 && (h.currentSpeedKt ?? 0) >= 0.7
    ? `风浪顶着 ${curKt} 节水流，海面容易起陡浪`
    : `${plainCurrentFeelZh(h.currentSpeedKt)}（${curKt} 节，${plainTideZh(h.tideState)}）`;

  const advice = sc.overall >= 78
    ? '非常适合出海作钓。'
    : sc.overall >= 65
      ? '条件不错，可以安排出海钓鱼。'
      : sc.overall >= 45
        ? '海况一般，出海请多留意风向和急流变化。'
        : '外海风浪或急流太猛，不建议出海，安全第一。';

  return `${boatPart}；${ripPart}。${advice}`;
}

export function buildChineseBullets(h, site, sc, gwrcMeta) {
  const bullets = [];
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const shelter = plainShelterZh(h.windDir, site.exposureBearing, site.openOcean);
  const visZh = plainVisLabelZh(sc.vis);

  bullets.push({
    tone: sc.calm >= 65 ? 'good' : sc.calm >= 45 ? 'warn' : 'bad',
    title: '海面风浪',
    text: `${plainCalmLabelZh(sc.calm)} — ${compassLabel(h.windDir, 'zh')}风 ${windKt} 节（${shelter}），浪高约 ${waveM} 米。`,
  });

  const rainText = h.rain72h < 5
    ? '最近 3 天几乎没怎么下雨'
    : `最近 3 天降雨约 ${h.rain72h.toFixed(0)} 毫米`;
  const pfg = gwrcMeta?.primaryFlowGauge;
  const riverText = pfg
    ? (pfg.latest > pfg.baseFlow * 1.4 ? '，附近河水偏大偏浑' : '，附近河水水位正常')
    : '';
  bullets.push({
    tone: sc.vis >= 68 ? 'good' : sc.vis >= 48 ? 'warn' : 'bad',
    title: '海水清澈度',
    text: `${visZh.desc}（估计看清 ${visZh.range}）— ${rainText}${riverText}。`,
  });

  const curKt = h.currentSpeedKt ?? 0;
  const sstText = h.sstC !== null ? `水温约 ${h.sstC.toFixed(1)}°C` : '水温正常';
  const oppWarn = (h.opposingCurrentFactor ?? 0) > 0.35 && curKt >= 0.5 ? '，水流顶着浪会更晃' : '';
  bullets.push({
    tone: curKt < 0.8 && !oppWarn ? 'good' : curKt < 1.3 ? 'warn' : 'bad',
    title: '水流与水温',
    text: `${sstText}，${plainCurrentFeelZh(curKt)}${oppWarn}。`,
  });

  if (sc.penalties.swellStir >= 12) {
    bullets.push({
      tone: 'warn',
      title: '水底余浑提醒',
      text: '过去两三天有过较大的浪，就算今天海面平了，水底的泥沙可能还需要一点时间沉淀。',
    });
  }

  return bullets;
}

export function buildChineseFishingBullets(h, site, sc) {
  const bullets = [];
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const gustKt = Math.round(h.windGustKt ?? windKt);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const curKt  = h.currentSpeedKt ?? 0;
  const maxCur = site.maxFishingCurrentKt || 1.7;

  // 1. Boating sea safety
  bullets.push({
    tone: sc.calm >= 65 ? 'good' : sc.calm >= 45 ? 'warn' : 'bad',
    title: '风浪与船况',
    text: `${plainBoatSeaZh(sc.calm)} — ${compassLabel(h.windDir, 'zh')}风 ${windKt} 节（阵风 ${gustKt} 节），浪高约 ${waveM} 米（${plainShelterZh(h.windDir, site.exposureBearing, site.openOcean)}）。`,
  });

  // 2. Drift & Rip warning
  const hasRip = (h.opposingCurrentFactor ?? 0) > 0.35 && curKt >= 0.7;
  bullets.push({
    tone: hasRip || curKt > maxCur ? 'bad' : curKt > maxCur * 0.8 ? 'warn' : 'good',
    title: '水流与下钩',
    text: hasRip
      ? `注意急流陡浪！水流 ${curKt.toFixed(1)} 节且与风浪方向对着顶，船只容易颠簸、铅坠难沉底。`
      : `${plainCurrentFeelZh(curKt)}（${curKt.toFixed(1)} 节，流向${compassLabel(h.currentDir, 'zh')}）— ${curKt <= maxCur * 0.85 ? '容易控船沉底，鱼口较好。' : '飘船较快，需要加重铅坠。'}`,
  });

  // 3. Tide & Barometer & Water Temp
  const sstText = h.sstC !== null ? `水温 ${h.sstC.toFixed(1)}°C` : '';
  const pDrop = (h.pressureTrend6h ?? 0) <= -3.5;
  bullets.push({
    tone: pDrop ? 'warn' : 'good',
    title: '潮汐与气压',
    text: `${plainTideZh(h.tideState)}，${plainPressureZh(h.pressureHpa, h.pressureTrend6h)}${sstText ? `，${sstText}` : ''}。`,
  });

  // 4. On-water rain / weather
  const rainNow = h.siteRainMm ?? 0;
  bullets.push({
    tone: rainNow < 0.5 ? 'good' : rainNow < 2.0 ? 'warn' : 'bad',
    title: '海上降雨',
    text: rainNow < 0.2 ? '海面基本无雨，视线良好。' : rainNow < 1.5 ? `海面有零星小雨（${rainNow.toFixed(1)} 毫米/时）。` : `海面降雨较大（${rainNow.toFixed(1)} 毫米/时），注意防雨与能见度。`,
  });

  return bullets;
}

export const STRINGS = {
  en: {
    pageTitle: 'DonDive ECMWF — Diving & Cook Strait Fishing Forecast',
    brandName: 'DonDive',
    brandSub: 'ECMWF 9 km Lab',
    modeDiving: 'Diving',
    modeFishing: 'Fishing',
    loadingHeader: 'Loading ECMWF…',
    loadingHero: 'Fetching ECMWF IFS 9 km, ECMWF WAM 9 km & live marine data…',
    modelLabBtn: 'Model Lab',
    refreshBtn: 'Refresh',
    addCustomSite: '+ Custom Spot',
    facesPrefix: 'Faces',
    openSeaTag: 'Open Sea',
    compareSwellmap: 'Compare on SwellMap ↗',
    compareMetservice: 'MetService Boating ↗',
    currentHour: 'Current Hour',
    selectedHour: 'Selected Hour',
    diveScoreCaption: 'Dive score / 100',
    fishScoreCaption: 'Fishing score / 100',
    calmTitle: 'Calmness (Anti-Chop)',
    visTitle: 'Visibility (Lagged)',
    boatSeaTitle: 'Boat Sea Comfort (Safety)',
    fishabilityTitle: 'Drift & Bite Conditions',
    windowsHeading: 'Best Daylight Windows (Next 7 Days)',
    windowsHeadingFish: 'Best Fishing Windows (Next 7 Days)',
    windowsSub: 'Click any day to inspect its peak daylight diving slot (06:00–19:00 NZ).',
    windowsSubFish: 'Click any day to inspect its safest 3-hour sustained boating window (05:00–19:00 NZ, calibrated to MetService NZ small-boat ratings).',
    scheduleHeading: 'Day Breakdown',
    scheduleSub: 'Compare DonDive, SwellMap & MetService across the selected day — click any slot to inspect.',
    step3h: 'Every 3h',
    step1h: 'Hourly',
    nowTag: 'Now',
    jumpNow: 'Jump to Now',
    timelineHeading: 'ECMWF Hourly Forecast & 14-Day Rain Memory',
    timelineHeadingFish: 'Cook Strait Hourly Boat & Fishing Forecast',
    timelineSub: 'Hover to scrub, click any hour to inspect exact score deductions and vectors.',
    tabScores: 'Dive Scores',
    tabScoresFish: 'Fishing Score',
    tabWaves: 'Waves & Swell',
    tabWavesFish: 'Waves & Chop',
    tabWind: 'Wind & Current',
    tabRain: '14d Rain & River',
    tabTide: 'Tide & Pressure',
    compassExposed: 'Exposed arc',
    compassSwell: 'Swell (from)',
    compassWind: 'Wind (from)',
    compassCurrent: 'Current (to)',
    breakdownTitle: 'Hour Physics Breakdown',
    provenanceTitle: 'Data Sources & Grid Provenance',
    provenanceSub: 'Exact models and grid cells used for the selected hour.',
    gwCamTitle: 'Wellington Harbour Webcams',
    gwCamSub: 'Beacon Hill entrance cameras · visual chop & clarity check',
    toraCamTitle: 'Tora–Martinborough Cam',
    toraCamSub: 'South Wairarapa live coastal view',
    gwFallback: 'Live Beacon Hill images could not be fetched directly.',
    gwOpenLink: 'Open Greater Wellington webcams ↗',
    toraFallback: 'Tora webcam image currently unavailable.',
    toraOpenLink: 'Open webcam page ↗',
    showDetailsBtn: 'Show Technical Details (Advanced)',
    hideDetailsBtn: 'Hide Technical Details',
    plainChecklistTitle: 'Conditions at a Glance',
    footerLeft: 'Fork of <strong>tangyfruits/dondive</strong> · Live gauges via Greater Wellington Regional Council (Hilltop) · Forecasts via Open-Meteo (ECMWF IFS 9 km, ECMWF WAM 9 km, MFWAM, Mercator Currents).',
    footerRight: 'Always check official MetService marine warnings, Cook Strait rips, tides, and vessel safety before heading out.',
    updatedPrefix: 'Updated',
    dayPeak: 'Peak',
    dayBest: 'Best',
    dayCalm: 'Calm',
    dayVis: 'Vis',
    dayBoat: 'Sea',
    dayFish: 'Drift',
    cardinals: ['N', 'E', 'S', 'W'],
  },
  zh: {
    pageTitle: 'DonDive 惠灵顿潜水与海钓天气 — 一眼看懂能不能出海',
    brandName: 'DonDive 潜水 · 海钓',
    brandSub: '惠灵顿 · 库克海峡',
    modeDiving: '潜水',
    modeFishing: '出海钓鱼',
    loadingHeader: '正在更新海况…',
    loadingHero: '正在获取最新风浪、水流与潮汐实况…',
    modelLabBtn: '高级调参',
    refreshBtn: '刷新',
    addCustomSite: '+ 添加钓点/潜点',
    facesPrefix: '朝向',
    openSeaTag: '外海',
    compareSwellmap: '查看 SwellMap ↗',
    compareMetservice: '查看 MetService 船况 ↗',
    currentHour: '当前时段',
    selectedHour: '已选时段',
    diveScoreCaption: '综合推荐分 / 100',
    fishScoreCaption: '出海推荐分 / 100',
    calmTitle: '海面平稳度（晃不晃）',
    visTitle: '海水清澈度（清不清）',
    boatSeaTitle: '出海平稳度（船晃不晃）',
    fishabilityTitle: '水流与作钓（好不好下钩）',
    windowsHeading: '未来 7 天哪天最适合潜水？',
    windowsHeadingFish: '未来 7 天哪天最适合出海钓鱼？',
    windowsSub: '点击任意一天，查看当天白天（06:00–19:00）最稳、最清的时段。',
    windowsSubFish: '点击任意一天，查看当天（05:00–19:00）连续 3 小时最稳、最安全的出海时段。',
    scheduleHeading: '当天分时段预报',
    scheduleSub: '对比本站、SwellMap 与 MetService 全天各时段海况 — 点击任意时间查看详情。',
    step3h: '每 3 小时',
    step1h: '逐小时',
    nowTag: '现在',
    jumpNow: '回到现在',
    timelineHeading: '未来 7 天潜水海况走势',
    timelineHeadingFish: '未来 7 天出海风浪与潮汐走势',
    timelineSub: '手指或鼠标滑动图表，可以查看具体某天几点钟的风浪与海况。',
    tabScores: '适不适合',
    tabScoresFish: '出海评分',
    tabWaves: '浪大不大',
    tabWavesFish: '浪大不大',
    tabWind: '风大不大',
    tabRain: '近期下雨',
    tabTide: '潮汐与气压',
    compassExposed: '朝海方向',
    compassSwell: '海浪来向',
    compassWind: '风的来向',
    compassCurrent: '水流去向',
    breakdownTitle: '专业分项说明',
    provenanceTitle: '数据来源（实测水文站 + 天气预报）',
    provenanceSub: '结合惠灵顿本地实测站点与欧洲气象海洋预报。',
    gwCamTitle: '惠灵顿港入口实景监控',
    gwCamSub: '直接看一眼海面有没有白浪（Beacon Hill 实时画面）',
    toraCamTitle: '托拉海岸实景监控',
    toraCamSub: '怀拉拉帕东海岸实时海面画面',
    gwFallback: '暂时无法直接加载实时监控图片。',
    gwOpenLink: '打开惠灵顿官方监控页面 ↗',
    toraFallback: '托拉海岸监控图片暂时无法加载。',
    toraOpenLink: '打开监控网页 ↗',
    showDetailsBtn: '展开专业数据与模型细节',
    hideDetailsBtn: '收起专业数据',
    plainChecklistTitle: '帮您看好的 4 个重点',
    footerLeft: '数据来自惠灵顿大区实测雨量/河流水位站（GWRC）与欧洲中期天气预报中心（ECMWF）。',
    footerRight: '本页面仅供参考，出海或下水前请务必查看官方海事预警、潮汐急流并确保安全。',
    updatedPrefix: '更新于',
    dayPeak: '最佳',
    dayBest: '推荐',
    dayCalm: '平稳',
    dayVis: '清澈',
    dayBoat: '船况',
    dayFish: '作钓',
    cardinals: ['北', '东', '南', '西'],
  },
};
