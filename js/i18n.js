/**
 * Internationalization (EN / 简体中文) & plain-language dive translator.
 *
 * English mode keeps the full ECMWF/GWRC scientific workbench;
 * Simplified Chinese mode translates everything into warm, everyday language
 * with zero meteorology jargon so anyone can tell at a glance if diving is good or bad.
 */

const LANG_KEY = 'dondive_ecmwf_lang_v1';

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
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export const SITE_NAMES_ZH = {
  pencarrow:     { name: '彭卡罗灯塔', region: '惠灵顿港入口东侧' },
  taputeranga:   { name: '岛湾 (Island Bay)', region: '惠灵顿南海岸' },
  'breaker-bay': { name: '断浪湾 (Breaker Bay)', region: '惠灵顿港入口西侧' },
  tora:          { name: '托拉海岸 (Tora)', region: '怀拉拉帕南岸' },
  makara:        { name: '马卡拉 (Makara)', region: '惠灵顿西海岸' },
};

export const SITE_NOTES_ZH = {
  pencarrow:     '位于惠灵顿港入口东侧。吹东北风或东风时岸边较平静；吹南风、西南风或下过大雨后河水冲出海口时，风浪会变大、海水会变浑。',
  taputeranga:   '惠灵顿经典潜水点。吹北风时岸边有山挡风、海面很平；吹南风或连续下雨后，浪大且水容易变浑。',
  'breaker-bay': '靠近惠灵顿港入口西侧。西北风时有遮挡，但大雨过后港内河水流出容易影响能见度。',
  tora:          '东海岸礁石区。吹西风或西北风、且连晴几天没下大雨时，水最清、最适合潜水。',
  makara:        '面朝西北方向，与南海岸正好相反。南风把南海岸吹乱时，这里反而常常风平浪静，注意潮汐水流即可。',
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
  if (lang === 'zh') {
    return `${m}月${d}日 ${DAYS_ZH[dt.getUTCDay()]}`;
  }
  return `${DAYS_EN[dt.getUTCDay()]} ${d} ${MONTHS_EN[m - 1]}`;
}

export function formatDayLabelLocalized(dateKey, lang = 'en') {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (lang === 'zh') {
    return `${DAYS_ZH[dt.getUTCDay()]} ${d}日`;
  }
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
  return {
    name: site.name,
    region: site.region,
    notes: site.notes || '',
  };
}

export function verdictInfo(score, lang = 'en') {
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

export function plainShelterZh(windDir, exposureBearing) {
  if (windDir === null || windDir === undefined) return '';
  const diff = Math.abs(((windDir - exposureBearing) % 360 + 540) % 360 - 180);
  if (diff >= 130) return '岸边挡风、较平';
  if (diff >= 75)  return '侧风';
  return '迎风、浪易碎';
}

export function plainWaveFeelZh(waveM, swellM) {
  const h = Math.max(waveM ?? 0, swellM ?? 0);
  if (h < 0.7) return '浪很小，轻松下水';
  if (h < 1.2) return '小浪，正常可潜';
  if (h < 1.7) return '有明显涌浪，注意晃动';
  return '浪大涌急，不太安全';
}

export function plainCurrentFeelZh(curKt) {
  if (curKt === null || curKt === undefined) return '水流平稳';
  if (curKt < 0.4) return '水流很缓';
  if (curKt < 0.8) return '水流轻微';
  if (curKt < 1.3) return '有一定水流';
  return '水流较急，注意体力';
}

/**
 * Build a warm, plain-Chinese one-sentence summary answering:
 * "Is it choppy? Is the water clear? Should Dad go diving?"
 */
export function buildChineseSummary(h, site, sc) {
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const visZh  = plainVisLabelZh(sc.vis);
  const shelter = plainShelterZh(h.windDir, site.exposureBearing);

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

/**
 * Plain-Chinese bullet checklist of what is good / what to watch out for.
 */
export function buildChineseBullets(h, site, sc, gwrcMeta) {
  const bullets = [];
  const windKt = Math.round(h.windSpeedKt ?? 0);
  const waveM  = (h.ecmwfWaveHeight ?? h.waveHeight ?? 0).toFixed(1);
  const shelter = plainShelterZh(h.windDir, site.exposureBearing);
  const visZh = plainVisLabelZh(sc.vis);

  // 1. Surface / chop
  bullets.push({
    tone: sc.calm >= 65 ? 'good' : sc.calm >= 45 ? 'warn' : 'bad',
    title: '海面风浪',
    text: `${plainCalmLabelZh(sc.calm)} — ${compassLabel(h.windDir, 'zh')}风 ${windKt} 节（${shelter}），浪高约 ${waveM} 米。`,
  });

  // 2. Water clarity & recent rain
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

  // 3. Current & water temp
  const curKt = h.currentSpeedKt ?? 0;
  const sstText = h.sstC !== null ? `水温约 ${h.sstC.toFixed(1)}°C` : '水温正常';
  const oppWarn = (h.opposingCurrentFactor ?? 0) > 0.35 && curKt >= 0.5 ? '，水流顶着浪会更晃' : '';
  bullets.push({
    tone: curKt < 0.8 && !oppWarn ? 'good' : curKt < 1.3 ? 'warn' : 'bad',
    title: '水流与水温',
    text: `${sstText}，${plainCurrentFeelZh(curKt)}${oppWarn}。`,
  });

  // 4. Recent big swell stir warning if relevant
  if (sc.penalties.swellStir >= 12) {
    bullets.push({
      tone: 'warn',
      title: '水底余浑提醒',
      text: '过去两三天有过较大的浪，就算今天海面平了，水底的泥沙可能还需要一点时间沉淀。',
    });
  }

  return bullets;
}

export const STRINGS = {
  en: {
    pageTitle: 'DonDive ECMWF — Chop, Swell, Current & Visibility Dive Forecast',
    brandName: 'DonDive',
    brandSub: 'ECMWF 9 km Lab',
    loadingHeader: 'Loading ECMWF…',
    loadingHero: 'Fetching ECMWF IFS 9 km, ECMWF WAM 9 km & GWRC live gauges…',
    modelLabBtn: 'Model Lab',
    refreshBtn: 'Refresh',
    addCustomSite: '+ Custom Site',
    facesPrefix: 'Faces',
    compareSwellmap: 'Compare on SwellMap ↗',
    currentHour: 'Current Hour',
    selectedHour: 'Selected Hour',
    diveScoreCaption: 'Dive score / 100',
    calmTitle: 'Calmness (Anti-Chop)',
    visTitle: 'Visibility (Lagged)',
    windowsHeading: 'Best Daylight Windows (Next 7 Days)',
    windowsSub: 'Click any day to inspect its peak daylight diving slot (06:00–19:00 NZ).',
    jumpNow: 'Jump to Now',
    timelineHeading: 'ECMWF Hourly Forecast & 14-Day Rain Memory',
    timelineSub: 'Hover to scrub, click any hour to inspect exact score deductions and vectors.',
    tabScores: 'Dive Scores',
    tabWaves: 'Waves & Swell',
    tabWind: 'Wind & Current',
    tabRain: '14d Rain & River',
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
    footerRight: 'Visibility estimates are a runoff/swell model — always check local tides and safety conditions before entering the water.',
    updatedPrefix: 'Updated',
    dayPeak: 'Peak',
    dayBest: 'Best',
    dayCalm: 'Calm',
    dayVis: 'Vis',
    cardinals: ['N', 'E', 'S', 'W'],
  },
  zh: {
    pageTitle: 'DonDive 惠灵顿潜水天气 — 一眼看懂能不能下水',
    brandName: 'DonDive 潜水天气',
    brandSub: '惠灵顿 · 怀拉拉帕',
    loadingHeader: '正在更新海况…',
    loadingHero: '正在获取最新风浪、海水与降雨实况…',
    modelLabBtn: '高级调参',
    refreshBtn: '刷新',
    addCustomSite: '+ 添加潜点',
    facesPrefix: '朝向',
    compareSwellmap: '查看 SwellMap ↗',
    currentHour: '当前时段',
    selectedHour: '已选时段',
    diveScoreCaption: '综合推荐分 / 100',
    calmTitle: '海面平稳度（晃不晃）',
    visTitle: '海水清澈度（清不清）',
    windowsHeading: '未来 7 天哪天最适合去？',
    windowsSub: '点击任意一天，查看当天白天（06:00–19:00）最稳、最清的时段。',
    jumpNow: '回到现在',
    timelineHeading: '未来 7 天海况走势',
    timelineSub: '手指或鼠标滑动图表，可以查看具体某天几点钟的风浪与清澈度。',
    tabScores: '适不适合',
    tabWaves: '浪大不大',
    tabWind: '风大不大',
    tabRain: '近期下雨',
    compassExposed: '朝海方向',
    compassSwell: '海浪来向',
    compassWind: '风的来向',
    compassCurrent: '水流去向',
    breakdownTitle: '专业分项说明',
    provenanceTitle: '数据来源（实测水文站 + 天气预报）',
    provenanceSub: '结合惠灵顿本地雨量河流水位站与欧洲气象预报。',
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
    footerRight: '本页面仅供参考，下水前请务必结合现场风浪、潮汐与个人身体状况确保安全。',
    updatedPrefix: '更新于',
    dayPeak: '最佳',
    dayBest: '推荐',
    dayCalm: '平稳',
    dayVis: '清澈',
    cardinals: ['北', '东', '南', '西'],
  },
};
