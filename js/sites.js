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
    exposureHalfAngle: 72,     // Exposed ~133°–277° (S/SW/W); partial shelter in light NE/E
    minSwellDiffraction: 0.45, // Cook Strait & southerly swell wraps tightly around the headland
    minWindShelter: 0.48,      // Partial NE/E lee; NW funnels straight down the harbour channel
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
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/five-mile-reef',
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
    exposureHalfAngle: 68,     // Exposed ~117°–253°; partial lee in light N/NW/NE
    minSwellDiffraction: 0.42, // Wrapping Cook Strait swell still surges inside the island
    minWindShelter: 0.45,      // Offshore northerly reduces shore chop, though strong N still gusts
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
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/owhiro-bay',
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
    exposureHalfAngle: 66,     // Exposed ~99°–231°; partial lee in light NW/NNW
    minSwellDiffraction: 0.44,
    minWindShelter: 0.48,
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
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/five-mile-reef',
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
    exposureHalfAngle: 75,     // Exposed ~050°–200°; partial lee in light W/NW
    minSwellDiffraction: 0.45,
    minWindShelter: 0.45,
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
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/cape-palliser',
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
    exposureHalfAngle: 75,     // Exposed ~220°–010°; partial inshore lee in light S/SE/E
    minSwellDiffraction: 0.48, // Cook Strait swell & tidal waves wrap around Ohau Point / Boom Rock
    minWindShelter: 0.50,      // Partial lee in light SE, but 15+ kt southerlies gust heavily off the hills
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
    notes: 'Opposite aspect to the South Coast — often diveable in light SE/S winds when Pencarrow and Taputeranga are blown out, but watch strong Cook Strait tidal rips (>1.5 kt) and gusty wrapping winds.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.660&lat=-41.215&dataset=ECMWF',
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/makara',
    webcamGroup: 'gw',
  },
];

export const FISHING_SITES = [
  {
    id: '78m-rise',
    activity: 'fishing',
    name: '78m Rise',
    region: 'Cook Strait Offshore · ~78–110 m',
    depthLabel: '78–110 m',
    openOcean: true,
    siteLat: -41.022,
    siteLon: 174.664,
    marineLat: -41.022,
    marineLon: 174.664,
    exposureBearing: 315,      // Exposed across Cook Strait from all directions
    exposureHalfAngle: 150,
    minSwellDiffraction: 0.90, // Open offshore bank — virtually zero land shelter
    minWindShelter: 0.92,
    maxFishingCurrentKt: 1.5,  // Deep drop (80m+) — hard to hold bottom above 1.5 kt
    runoffHalfLifeHours: 24,
    swellStirHalfLifeHours: 18,
    rainSensitivityMm: 60,
    catchments: [],
    gwrcRainGauges: [],
    gwrcFlowGauges: [],
    notes: 'Deep offshore Cook Strait bank WNW of Mana Island (41°01.3′S, 174°39.9′E, ~78–110 m). Classic hapuka, bluenose, terakihi & kingfish ground. Completely exposed to Cook Strait wind, swell, and strong tidal drift — needs light winds (< 10–12 kt) and manageable current to hold bottom safely.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.664&lat=-41.022&dataset=ECMWF',
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/78-metre-rise',
    webcamGroup: 'gw',
  },
  {
    id: 'hunter-bank',
    activity: 'fishing',
    name: 'Hunter Bank',
    region: 'Kapiti–Mana Offshore · 15–80 m',
    depthLabel: '15–80 m',
    openOcean: true,
    siteLat: -40.969,
    siteLon: 174.816,
    marineLat: -40.969,
    marineLon: 174.816,
    exposureBearing: 300,      // Open W/NW/SW; minimal distant coast shelter from E
    exposureHalfAngle: 135,
    minSwellDiffraction: 0.82,
    minWindShelter: 0.85,
    maxFishingCurrentKt: 1.7,  // Steep pinnacle creates strong rips & overfalls
    runoffHalfLifeHours: 24,
    swellStirHalfLifeHours: 18,
    rainSensitivityMm: 60,
    catchments: [],
    gwrcRainGauges: [],
    gwrcFlowGauges: [],
    notes: 'Offshore reef midway between Kapiti and Mana Islands (40°58.1′S, 174°49.0′E), rising sharply from ~80 m to 15 m. Prime kingfish, terakihi, blue cod & snapper mark. Watch steep wind-against-tide chop over the shallow peak.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.816&lat=-40.969&dataset=ECMWF',
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/hunter-bank',
    webcamGroup: 'gw',
  },
  {
    id: 'karori-light',
    activity: 'fishing',
    name: 'Karori Light',
    region: 'Cook Strait · Karori Rip',
    depthLabel: '15–60 m',
    openOcean: true,           // Cook Strait funnels BOTH N/NW and S/SW right across Karori Rock
    siteLat: -41.345,
    siteLon: 174.651,
    marineLat: -41.355,
    marineLon: 174.640,
    exposureBearing: 250,      // Exposed to Cook Strait NW/N and S/SW funnels; only slight shelter in light E
    exposureHalfAngle: 145,
    minSwellDiffraction: 0.80,
    minWindShelter: 0.85,
    maxFishingCurrentKt: 1.9,  // Famous Karori Rip — extreme standing waves when wind opposes tide
    runoffHalfLifeHours: 24,
    swellStirHalfLifeHours: 18,
    rainSensitivityMm: 60,
    catchments: [],
    gwrcRainGauges: [],
    gwrcFlowGauges: [],
    notes: 'Karori Rock Lighthouse on Wellington’s SW corner (41°20.7′S, 174°39.1′E). Productive kingfish, blue cod & terakihi around the reef edge, but exposed to both Cook Strait northerly and southerly funnels plus the infamous Karori Rip — avoid whenever wind exceeds 12 kt or opposes the tide.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.640&lat=-41.355&dataset=ECMWF',
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/karori-light',
    webcamGroup: 'gw',
  },
  {
    id: 'makara-fish',
    activity: 'fishing',
    name: 'Makara',
    region: 'Wellington West Coast · 10–50 m',
    depthLabel: '10–50 m',
    openOcean: false,
    siteLat: -41.215,
    siteLon: 174.685,
    marineLat: -41.215,
    marineLon: 174.650,
    exposureBearing: 295,      // Faces WNW; partial inshore lee in light S/SE/E, still gusty offshore
    exposureHalfAngle: 95,
    minSwellDiffraction: 0.72,
    minWindShelter: 0.75,
    maxFishingCurrentKt: 1.8,
    runoffHalfLifeHours: 24,
    swellStirHalfLifeHours: 18,
    rainSensitivityMm: 60,
    catchments: [],
    gwrcRainGauges: [],
    gwrcFlowGauges: [],
    notes: 'Makara Beach launch, fenceline reef & Boom Rock approaches (41°12.9′S, 174°41.1′E). Great snapper, blue cod & kingfish fishing. Partial lee in light S/SE winds compared to the open Strait, though gusts still wrap off the hills and Boom Rock; rough in any NW/W.',
    swellmapUrl: 'https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon=174.650&lat=-41.215&dataset=ECMWF',
    metserviceUrl: 'https://www.metservice.com/marine/regions/kapiti-wellington/boating/locations/makara',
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

export function getSitesForMode(mode = 'diving') {
  const custom = loadCustomSites().filter(s => (s.activity || 'diving') === mode);
  if (mode === 'fishing') {
    return [...FISHING_SITES, ...custom];
  }
  return [...SITES, ...custom];
}
