/**
 * Live Wellington Harbour (GW Beacon Hill) & Tora–Martinborough webcams,
 * preserved from upstream DonDive for visual cross-checking against ECMWF forecasts.
 */

const GW_URL      = 'https://www.gw.govt.nz/environment/harbours-and-coasts/wellington-harbour-entrance-webcams-and-radio/';
const GW_CAM_BASE = 'https://www.gw.govt.nz/assets/_webcam-captures-60';
const TORA_URL    = 'https://webcams.teletronics.net.nz/Tora-martinborough.jpg';

const GW_SNAP_CAMS = [
  { id: 'snap_c4', label: 'Beacon Hill – Camera 4' },
  { id: 'snap_c3', label: 'Beacon Hill – Camera 3' },
  { id: 'snap_c2', label: 'Beacon Hill – Camera 2' },
];

const PROXIES = [
  {
    url: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    extract: res => res.text(),
  },
  {
    url: u => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`,
    extract: async res => {
      const data = await res.json();
      if (!data?.contents) throw new Error('Empty proxy response');
      return data.contents;
    },
  },
];

const NON_CONTENT_ASSET_RE = /\.(svg|gif|ico|woff2?|ttf|eot|mp4|webm)(\?|$)/i;
const NON_CONTENT_NAME_RE  = /sprite|logo|icon|pixel|spacer|blank|track|badge|avatar|button/i;

function resolveUrl(src, base) {
  if (!src) return null;
  try {
    if (/^https?:\/\//.test(src)) return src;
    if (src.startsWith('//')) return 'https:' + src;
    return new URL(src, base).href;
  } catch {
    return null;
  }
}

async function fetchViaProxy(url) {
  const attempts = PROXIES.map(async proxy => {
    const res = await fetch(proxy.url(url), { signal: AbortSignal.timeout(7_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await proxy.extract(res);
    if (!body) throw new Error('Empty body');
    return body;
  });
  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
}

function gwSnapUrl(ts, camId) {
  return `${GW_CAM_BASE}/${ts}/${camId}-${ts}.jpg`;
}

function checkImageLoads(src, timeoutMs = 4500) {
  return new Promise(resolve => {
    const img = new Image();
    const timer = setTimeout(() => { img.src = ''; resolve(false); }, timeoutMs);
    const done = ok => { clearTimeout(timer); resolve(ok); };
    img.onload  = () => done(true);
    img.onerror = () => done(false);
    img.src = src;
  });
}

function extractGwImagesFromHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let nodes = [...doc.querySelectorAll('.webcam-captures img, .webcam-capture img')];
  if (nodes.length === 0) {
    nodes = [...doc.querySelectorAll('img[src*="_webcam-captures"], img[data-src*="_webcam-captures"]')];
  }
  const seen = new Set();
  const cams = [];
  for (const img of nodes) {
    const raw = img.getAttribute('data-src') || img.getAttribute('src') || '';
    const resolved = resolveUrl(raw, GW_URL);
    if (!resolved || NON_CONTENT_ASSET_RE.test(resolved) || NON_CONTENT_NAME_RE.test(resolved)) continue;
    const src = resolved.replace(/\?$/, '');
    if (seen.has(src)) continue;
    seen.add(src);
    const caption = img.closest('figure')?.querySelector('figcaption')?.textContent || img.alt || '';
    const clean = caption.trim();
    const snapMatch = src.match(/snap_c(\d+)/i);
    const label = (clean && !/^webcam\s+location$/i.test(clean))
      ? clean
      : snapMatch
        ? `Beacon Hill – Camera ${snapMatch[1]}`
        : `Beacon Hill – View ${cams.length + 1}`;
    cams.push({ src, label });
  }
  return cams;
}

async function findGwSnapImages() {
  const STEP = 300;
  const OFFSETS = [3, 4, 5, 6, 7, 2, 8, 1, 9, 0, 10, 11, 12, 13, 14, 15];
  const now = Math.floor(Date.now() / 1000);
  const currentWindow = Math.floor(now / STEP) * STEP;

  for (let w = 0; w <= 3; w++) {
    const base = currentWindow - w * STEP;
    const candidates = OFFSETS.map(o => base + o).filter(ts => ts <= now + 5);
    if (candidates.length === 0) continue;
    try {
      const ts = await Promise.any(candidates.map(async ts => {
        if (await checkImageLoads(gwSnapUrl(ts, GW_SNAP_CAMS[0].id))) return ts;
        throw new Error('404');
      }));
      return GW_SNAP_CAMS.map(cam => ({ src: gwSnapUrl(ts, cam.id), label: cam.label }));
    } catch {
      // try earlier 5-min window
    }
  }
  return [];
}

export async function loadBeaconHillWebcams(gridEl, fallbackEl, onOpenLightbox) {
  gridEl.innerHTML = '<div class="cam-loading">Checking live Beacon Hill feeds…</div>';
  fallbackEl.classList.add('hidden');

  let cams = [];
  const html = await fetchViaProxy(`${GW_URL}?_=${Math.floor(Date.now() / 60_000)}`);
  if (html) cams = extractGwImagesFromHtml(html);
  if (cams.length === 0) cams = await findGwSnapImages();

  if (cams.length === 0) {
    gridEl.innerHTML = '';
    fallbackEl.classList.remove('hidden');
    return;
  }

  gridEl.innerHTML = '';
  let pending = cams.length;
  let visible = 0;
  const onSettle = ok => {
    if (ok) visible++;
    if (--pending === 0 && visible === 0) {
      gridEl.innerHTML = '';
      fallbackEl.classList.remove('hidden');
    }
  };

  cams.forEach(({ src, label }) => {
    const figure = document.createElement('figure');
    figure.className = 'cam-tile';
    const img = new Image();
    img.src = src;
    img.alt = label;
    img.loading = 'lazy';
    img.onload = () => onSettle(true);
    img.onerror = () => { figure.remove(); onSettle(false); };
    const cap = document.createElement('figcaption');
    cap.textContent = label;
    figure.append(img, cap);
    figure.addEventListener('click', () => onOpenLightbox(src, label));
    gridEl.appendChild(figure);
  });
}

export function refreshToraWebcam(imgEl, errorEl) {
  if (!imgEl) return;
  const url = new URL(TORA_URL);
  url.searchParams.set('_t', Date.now());
  imgEl.onerror = () => {
    imgEl.classList.add('hidden');
    errorEl.classList.remove('hidden');
  };
  imgEl.onload = () => {
    imgEl.classList.remove('hidden');
    errorEl.classList.add('hidden');
  };
  imgEl.src = url.toString();
}
