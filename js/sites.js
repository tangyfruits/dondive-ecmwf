/**
 * Dive site definitions for DonDive ECMWF.
 *
 * Each site specifies:
 * - siteLat / siteLon: coastal location for ECMWF IFS 9 km wind & weather
 * - marineLat / marineLon: offshore point (cell_selection=sea) for ECMWF WAM 9 km, MFWAM swell partition & Mercator currents
 * - exposureBearing: compass direction (degrees, 0=N, 90=E, 180=S, 270=W) the dive site faces out to open water
 * - exposureHalfAngle: angular half-width (deg) of the exposed ocean window around exposureBearing
 * - catchments: inland watershed coordinates sampled via ECMWF IFS 9 km historical rain (past 14 days) to model runoff silt
 * - runoffHalfLifeHours: exponential decay half-life for catchment rainfall runoff affecting visibility
 * - swellStirHalfLifeHours: exponential decay half-life for bottom sediment resuspension after large swell
 * - plumeBearing: direction FROM which murky river/harbour plumes arrive onto the site (optional)
 * - swellmapUrl: optional reference link to SwellMap for cross-checking
 */

export const SITES = [
  {
    id: 'pencarrow',
    name: 'Pencarrow Lighthouse',
    region: 'Wellington Harbour Entrance · East',
    siteLat: -41.360,
    siteLon: 174.848,
    marineLat: -41.380,
    marineLon: 174.848,
    exposureBearing: 205,      // Faces SSW into Cook Strait / harbour approach
    exposureHalfAngle: 68,     // Exposed ~137°–273° (S/SW/W); sheltered in NNE/NE/E off the hills
    minSwellDiffraction: 0.25, // Cook Strait & southerly swell wraps tightly around the headland
    minWindShelter: 0.30,      // NE/E offshore shelter; note NW funnels down the harbour channel
    runoffHalfLifeHours: 42,   // Direct Wellington Harbour (Hutt) & Wainuiomata runoff influence
    swellStirHalfLifeHours: 26,
    rainSensitivityMm: 34,     // Calibrated for mountain+valley gauge totals
    plumeFromBearing: 335,     // Harbour outflow sweeps down from NNW past the lighthouse
    plumeSensitivity: 0.38,
    catchments: [
      { name: 'Hutt River / Harbour Outflow', lat: -41.130, lon: 175.090, weight: 0.55 },
      { name: 'Wainuiomata / Pencarrow Hills', lat: -41.300, lon: 174.960, weight: 0.45 },
    ],
    gwrcRainGauges: [
      { site: 'Hutt River at Kaitoke Headworks',       label: 'Kaitoke Headworks (Hutt)', weight: 0.45 },
      { site: 'Hutt River at Shandon Golf Club',       label: 'Lower Hutt (Shandon)',     weight: 0.20 },
      { site: 'Wainuiomata River at Wainui Reservoir', label: 'Wainuiomata Reservoir',    weight: 0.35 },
    ],
    gwrcFlowGauges: [
      { site: 'Hutt River at Taita Gorge',             label: 'Hutt River (Taita Gorge)', weight: 0.70, baseFlow: 18, dirtyFlow: 65 },
      { site: 'Wainuiomata River at Leonard Wood Park', label: 'Wainuiomata River',       weight: 0.30, baseFlow: 3.0, dirtyFlow: 12 },
    ],
    notes: 'Eastern headland of Wellington Harbour entrance (41.360°S, 174.848°E). Sheltered in light NE/E winds; exposed to southerly/SW swells and strong tidal flow through the entrance. Uses live GWRC Hutt & Wainuiomata gauges for past 14d ground truth — Beacon Hill webcams look directly across at Pencarrow.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.848&lat=-41.360&dataset=ECMWF',
    webcamGroup: 'gw',
  },
  {
    id: 'taputeranga',
    name: 'Taputeranga / Island Bay',
    region: 'Wellington South Coast',
    siteLat: -41.351,
    siteLon: 174.773,
    marineLat: -41.375,
    marineLon: 174.785,
    exposureBearing: 185,      // Faces S / SSW into Cook Strait
    exposureHalfAngle: 62,     // Exposed ~123°–247°; sheltered in N/NW/NE
    minSwellDiffraction: 0.22, // Wrapping swell still contributes slightly
    minWindShelter: 0.28,      // Offshore northerly flattens surface chop
    runoffHalfLifeHours: 36,   // Cook Strait flushes moderately fast
    swellStirHalfLifeHours: 24,
    rainSensitivityMm: 36,     // Decayed catchment rain (mm) causing major visibility drop
    plumeFromBearing: 105,     // Wellington Harbour outflow lies to the E/ESE
    plumeSensitivity: 0.25,
    catchments: [
      { name: 'Wellington South / Owhiro', lat: -41.315, lon: 174.755, weight: 0.50 },
      { name: 'Hutt Valley / Rimutaka',    lat: -41.150, lon: 175.080, weight: 0.50 },
    ],
    gwrcRainGauges: [
      { site: 'Wellington at Te Papa',           label: 'Wellington City (Te Papa)', weight: 0.50 },
      { site: 'Hutt River at Kaitoke Headworks', label: 'Kaitoke Headworks (Hutt)',  weight: 0.50 },
    ],
    gwrcFlowGauges: [
      { site: 'Hutt River at Taita Gorge',       label: 'Hutt River (Taita Gorge)',  weight: 1.00, baseFlow: 20, dirtyFlow: 75 },
    ],
    notes: 'Classic Wellington marine reserve. Northerlies blow offshore and flatten chop; southerlies and harbour runoff from heavy Hutt/city rain quickly drop visibility.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.773&lat=-41.351&dataset=ECMWF',
    webcamGroup: 'gw',
  },
  {
    id: 'breaker-bay',
    name: 'Breaker Bay / Barrett Reef',
    region: 'Wellington Harbour Entrance',
    siteLat: -41.335,
    siteLon: 174.832,
    marineLat: -41.360,
    marineLon: 174.854,
    exposureBearing: 165,      // Faces SSE across harbour mouth
    exposureHalfAngle: 60,     // Exposed ~105°–225°; sheltered in NW/NNW
    minSwellDiffraction: 0.24,
    minWindShelter: 0.30,
    runoffHalfLifeHours: 42,   // Direct harbour outflow channel
    swellStirHalfLifeHours: 26,
    rainSensitivityMm: 32,     // Very sensitive to Hutt River plume
    plumeFromBearing: 15,      // Harbour outflow exits from N/NNE
    plumeSensitivity: 0.35,
    catchments: [
      { name: 'Hutt River Catchment',       lat: -41.130, lon: 175.090, weight: 0.65 },
      { name: 'Wainuiomata / Orongorongo',  lat: -41.280, lon: 174.960, weight: 0.35 },
    ],
    gwrcRainGauges: [
      { site: 'Hutt River at Kaitoke Headworks',       label: 'Kaitoke Headworks (Hutt)', weight: 0.55 },
      { site: 'Hutt River at Shandon Golf Club',       label: 'Lower Hutt (Shandon)',     weight: 0.20 },
      { site: 'Wainuiomata River at Wainui Reservoir', label: 'Wainuiomata Reservoir',    weight: 0.25 },
    ],
    gwrcFlowGauges: [
      { site: 'Hutt River at Taita Gorge',             label: 'Hutt River (Taita Gorge)', weight: 0.80, baseFlow: 18, dirtyFlow: 65 },
      { site: 'Wainuiomata River at Leonard Wood Park', label: 'Wainuiomata River',       weight: 0.20, baseFlow: 3.0, dirtyFlow: 12 },
    ],
    notes: 'Original DonDive SwellMap coordinates. Sheltered from NW wind, but directly in the path of Hutt River outflow after rain and strong harbour entrance tidal currents.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.854&lat=-41.347&dataset=ECMWF',
    webcamGroup: 'gw',
  },
  {
    id: 'tora',
    name: 'Tora Coast',
    region: 'South Wairarapa',
    siteLat: -41.520,
    siteLon: 175.505,
    marineLat: -41.540,
    marineLon: 175.535,
    exposureBearing: 125,      // Faces SE / ESE into Pacific
    exposureHalfAngle: 70,     // Exposed ~055°–195°; offshore in W/NW
    minSwellDiffraction: 0.26,
    minWindShelter: 0.25,
    runoffHalfLifeHours: 54,   // Awhea silt lingers longer on eastern coast
    swellStirHalfLifeHours: 28,
    rainSensitivityMm: 32,
    plumeFromBearing: 310,     // Awhea River drains from inland NW hills
    plumeSensitivity: 0.20,
    catchments: [
      { name: 'Awhea River / Tora Hills',   lat: -41.460, lon: 175.430, weight: 0.70 },
      { name: 'Haurangi / East Wairarapa',  lat: -41.410, lon: 175.310, weight: 0.30 },
    ],
    gwrcRainGauges: [
      { site: 'Awhea at Stoney Creek',    label: 'Awhea at Stoney Creek', weight: 0.70 },
      { site: 'Pahaoa River at Hinakura', label: 'Pahaoa at Hinakura',    weight: 0.30 },
    ],
    gwrcFlowGauges: [],
    notes: 'Exposed eastern Wairarapa reef coast. Best in light W/NW offshore winds after several dry days on the Awhea at Stoney Creek gauge with low easterly/southerly swell.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=175.515&lat=-41.522&dataset=ECMWF',
    webcamGroup: 'tora',
  },
  {
    id: 'makara',
    name: 'Makara / Boom Rock',
    region: 'Wellington West Coast',
    siteLat: -41.215,
    siteLon: 174.700,
    marineLat: -41.215,
    marineLon: 174.655,
    exposureBearing: 295,      // Faces WNW into Cook Strait / Tasman
    exposureHalfAngle: 62,     // Exposed ~233°–357°; sheltered in S/SE/E
    minSwellDiffraction: 0.20,
    minWindShelter: 0.26,
    runoffHalfLifeHours: 30,   // Fast Cook Strait tidal exchange
    swellStirHalfLifeHours: 22,
    rainSensitivityMm: 42,
    plumeFromBearing: 120,
    plumeSensitivity: 0.15,
    catchments: [
      { name: 'Makara Stream / West Hills', lat: -41.235, lon: 174.745, weight: 1.00 },
    ],
    gwrcRainGauges: [
      { site: 'Kaiwharawhara Stream at Karori Reservoir', label: 'Karori Reservoir (West Hills)', weight: 1.00 },
    ],
    gwrcFlowGauges: [],
    notes: 'Opposite aspect to the South Coast — often diveable in SE/S winds when Pencarrow and Taputeranga are blown out. Watch Cook Strait tidal currents.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.660&lat=-41.215&dataset=ECMWF',
    webcamGroup: 'gw',
  },
];

const CUSTOM_SITES_KEY = 'dondive_ecmwf_custom_sites_v1';

export function loadCustomSites() {
  try {
    const raw = localStorage.getItem(CUSTOM_SITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomSite(site) {
  const existing = loadCustomSites().filter(s => s.id !== site.id);
  existing.push(site);
  localStorage.setItem(CUSTOM_SITES_KEY, JSON.stringify(existing));
  return existing;
}

export function deleteCustomSite(siteId) {
  const remaining = loadCustomSites().filter(s => s.id !== siteId);
  localStorage.setItem(CUSTOM_SITES_KEY, JSON.stringify(remaining));
  return remaining;
}

export function getAllSites() {
  return [...SITES, ...loadCustomSites()];
}
