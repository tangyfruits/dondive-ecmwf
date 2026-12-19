# DonDive · ECMWF

An ECMWF-powered fork of [`tangyfruits/dondive`](https://github.com/tangyfruits/dondive) focused on forecasting **whether diving conditions will be calm (low chop/surge) and clear (good underwater visibility)** using open numerical weather & marine models plus 14-day historical catchment rainfall.

---

## How the Hybrid GWRC + ECMWF Data Pipeline Works

All observations and forecasts are fetched directly from the browser with no API key required:

| Signal | Model / Source | Resolution & Window | Purpose |
|---|---|---|---|
| **Historical Rain (Ground Truth)** | **GWRC Hilltop Live Gauges** (`hilltop.gw.govt.nz`) | Physical tipping-bucket gauges · past 14d hourly | Real catchment rainfall (Kaitoke, Lower Hutt, Wainuiomata, Te Papa, Awhea, Karori) capturing steep mountain rain |
| **River Discharge (Ground Truth)** | **GWRC Hilltop Live Gauges** (`hilltop.gw.govt.nz`) | Physical river flow (`m³/s`) · past 14d hourly | Hutt River (Taita Gorge) & Wainuiomata River flow pulses tracking actual dirty-water harbour/coastal plumes |
| **Wind, Gusts & Forecast Rain** | **ECMWF IFS HRES** (`models=ecmwf_ifs` via Open-Meteo) | 9 km · 14d past + 7d forecast | Local wind chop vs. site shelter arc, plus seamless 7-day future catchment rain beyond live gauges |
| **Total Wave State** | **ECMWF WAM** (`models=ecmwf_wam` via Open-Meteo) | 9 km · 3d past + 7d forecast | Combined significant wave height, period, and direction |
| **Wind-Wave vs. Swell Partition** | **Météo-France MFWAM** (`models=meteofrance_wave`, forced by ECMWF IFS winds) | ~9 km · 3d past + 7d forecast | Separates short-period wind-wave chop from long-period groundswell surge |
| **Ocean Currents, SST & Tides** | **Mercator / Météo-France Currents** (`models=meteofrance_currents`) | ~9 km · 3d past + 7d forecast | Fills ECMWF's ocean-current gap: drift speed, wave-opposing steepening, plume steering, SST, and sea level |

---

## Dive Scoring Model (`js/scoring.js` & `tools/ecmwf_probe.py`)

Every hour is split into two transparent sub-scores (0–100) and combined with a **bottleneck-aware formula** so flat brown runoff water or crystal-clear 2.5 m chop never scores "Good":

1. **Calmness (Anti-Chop & Low Surge)**
   - **Directional wind chop:** Scales `wind_speed_10m` and `wind_gusts_10m` by the site's exposure arc (offshore winds flatten chop; onshore winds amplify it).
   - **Short-period wind-wave steepness:** Computes deep-water steepness $H / (1.56\,T^2)$ on MFWAM wind waves.
   - **Swell & underwater surge:** Weights directional swell height and period (long-period swell > 11 s adds reef surge).
   - **Current drift & opposing-wave steepening:** Flags hours where ocean current opposes wave propagation direction (`> 110°`).

2. **Visibility (Lagged Underwater Clarity)**
   - **Exponentially decayed 14-day catchment rain load:** Accumulates weighted inland rainfall with a site-specific runoff half-life (e.g. 36 h for Taputeranga, 42 h for Breaker Bay / Hutt outflow, 54 h for Tora / Awhea River).
   - **Antecedent 72-hour swell sediment stir:** Decaying wave-energy memory ($H_{\text{eff}}^2 \cdot T$) capturing seabed resuspension after recent storms.
   - **Plume steering:** Adjusts visibility when elevated runoff coincides with ocean currents pushing harbour/river outflow onto or away from the reef.

Use the in-app **Model Lab** sliders to tune thresholds live and calibrate against your own dive logs (persisted in `localStorage`), or add custom NZ dive sites with custom facing bearings and inland catchment coordinates.

---

## Preconfigured Dive Sites

- **Pencarrow Lighthouse** (Wellington Harbour Entrance · East — faces SSW 205°, Hutt River + Wainuiomata/Pencarrow catchments)
- **Taputeranga / Island Bay** (Wellington South Coast — faces S 185°, Wellington South + Hutt catchments)
- **Breaker Bay / Barrett Reef** (Wellington Harbour Entrance — faces SSE 165°, Hutt + Wainuiomata catchments; matches original `dondive` SwellMap coordinates)
- **Tora Coast** (South Wairarapa — faces SE 125°, Awhea River + Haurangi catchments)
- **Makara / Boom Rock** (Wellington West Coast — faces WNW 295°, sheltered when southerlies blow out the South Coast)

Live **Wellington Harbour (Beacon Hill)** and **Tora–Martinborough** webcams from upstream `dondive` are preserved at the bottom for real-time visual cross-checks.

---

## Running Locally

### Web Dashboard

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

### Python CLI Explorer (zero dependencies)

```bash
python3 tools/ecmwf_probe.py --all
python3 tools/ecmwf_probe.py --site tora --json tora_forecast.json
```

---

## Upstream Webcam Collector

The original `collector/` Cloudflare R2 webcam archiver from `tangyfruits/dondive` is preserved unchanged in [`collector/`](collector/).
