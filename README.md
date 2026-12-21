# DonDive · ECMWF

An ECMWF-powered fork of [`tangyfruits/dondive`](https://github.com/tangyfruits/dondive) for forecasting **Wellington & Cook Strait diving and boat fishing conditions** using open numerical weather/marine models plus live Greater Wellington Regional Council (GWRC) rain and river gauges.

- **Live Web App (English):** https://tangyfruits.github.io/dondive-ecmwf/
- **Boat Fishing Mode:** https://tangyfruits.github.io/dondive-ecmwf/?mode=fishing
- **Plain-Language Simplified Chinese (`中文`):** https://tangyfruits.github.io/dondive-ecmwf/?lang=zh (and `?mode=fishing&lang=zh`)

---

## How the Hybrid GWRC + ECMWF Data Pipeline Works

All observations and forecasts are fetched directly from the browser with no API key required (with an hourly GitHub Actions GWRC snapshot fallback at `data/gwrc-latest.json`):

| Signal | Model / Source | Resolution & Window | Purpose |
|---|---|---|---|
| **Historical Rain (Ground Truth)** | **GWRC Hilltop Live Gauges** (`hilltop.gw.govt.nz`) | Physical tipping-bucket gauges · past 14d hourly | Real catchment rainfall (Kaitoke, Lower Hutt, Wainuiomata, Te Papa, Awhea, Karori) capturing steep mountain rain |
| **River Discharge (Ground Truth)** | **GWRC Hilltop Live Gauges** (`hilltop.gw.govt.nz`) | Physical river flow (`m³/s`) · past 14d hourly | Hutt River (Taita Gorge) & Wainuiomata River flow pulses tracking actual dirty-water harbour/coastal plumes |
| **Wind, Gusts, Pressure & Forecast Rain** | **ECMWF IFS HRES** (`models=ecmwf_ifs` via Open-Meteo) | 9 km · 14d past + 7d forecast | Local wind chop & gusts, barometric trends, plus seamless 7-day future catchment rain beyond live gauges. **Fishing marks force `cell_selection=sea`** so coastal hills don't artificially dampen offshore wind |
| **Total Wave State** | **ECMWF WAM** (`models=ecmwf_wam` via Open-Meteo) | 9 km · 3d past + 7d forecast | Combined significant wave height, period, and direction |
| **Wind-Wave vs. Swell Partition** | **Météo-France MFWAM** (`models=meteofrance_wave`, forced by ECMWF IFS winds) | ~9 km · 3d past + 7d forecast | Separates short-period wind-wave chop from long-period groundswell surge |
| **Ocean Currents, SST & Tides** | **Mercator / Météo-France Currents** (`models=meteofrance_currents`) | ~9 km · 3d past + 7d forecast | Drift speed, Cook Strait wind-against-tide rip steepening, plume steering, sea surface temperature, and tide rate |

---

## 1. Dive Scoring Model (`scoreDataset` in `js/scoring.js` & `tools/ecmwf_probe.py`)

Every hour is split into two transparent sub-scores (`0–100`) and combined with a **bottleneck-aware formula** so flat brown runoff water or crystal-clear 2.5 m chop never scores "Good":

1. **Calmness (Anti-Chop & Low Surge)**
   - **Directional wind chop:** Scales `wind_speed_10m` and `wind_gusts_10m` by the site's exposure arc (offshore winds flatten chop; onshore winds amplify it).
   - **Short-period wind-wave steepness:** Computes deep-water steepness $H / (1.56\,T^2)$ on MFWAM wind waves.
   - **Swell & underwater surge:** Weights directional swell height and period (long-period swell > 11 s adds reef surge).
   - **Current drift & opposing-wave steepening:** Flags hours where ocean current opposes wave propagation direction (`> 110°`).

2. **Visibility (Lagged Underwater Clarity)**
   - **Exponentially decayed 14-day catchment rain load:** Accumulates weighted inland rainfall with a site-specific runoff half-life (e.g. 36 h for Taputeranga, 42 h for Breaker Bay / Pencarrow Hutt outflow, 54 h for Tora / Awhea River).
   - **River flow pulse:** Blends real GWRC river discharge (`m³/s` vs. baseflow) so mountain rain that never hits the coastal rain gauge still shows up as harbour/coastal turbidity.
   - **Antecedent 72-hour swell sediment stir:** Decaying wave-energy memory ($H_{\text{eff}}^2 \cdot T$) capturing seabed resuspension after recent storms.
   - **Plume steering:** Adjusts visibility when elevated runoff coincides with ocean currents pushing harbour/river outflow onto or away from the reef.

---

## 2. Cook Strait Boat Fishing Model (`scoreFishingDataset` in `js/scoring.js`)

Boat fishing in Cook Strait has very different failure modes from shore diving: muddy river runoff matters far less offshore, whereas **sustained wind, gusts, combined sea height, steep wind-against-tide rips, and bottom-holding drift** determine both safety and fishability.

### Ocean-Cell Wind Selection (`cell_selection=sea`)
Open-Meteo's Forecast API defaults to `cell_selection=land` (designed for towns/weather stations). For coastal Cook Strait marks within ~10 km of steep terrain (**Hunter Bank**, **Karori Light**, **Makara**), land-cell selection applies terrestrial surface friction that can cut ECMWF 10 m sustained wind speeds by **35–50%** while leaving gusts high. For all fishing marks, [`fetchAtmosphericBatch`](js/ecmwf.js) explicitly requests `cell_selection=sea` at each mark's offshore marine coordinate so winds reflect true open-water conditions.

### Two Sub-Scores + Safety Ceilings

1. **Boat Sea Comfort & Safety (`0–100`, calibrated to MetService NZ small-boat ratings)**
   - **Effective wind & gust punch:** Combines sustained wind (`72%`), gusts (`28%`), and extra penalty when gusts exceed `1.25×` sustained wind, scaled by tight offshore exposure floors (`0.92` at 78m Rise, `0.85` at Hunter Bank & Karori Light, `0.75` at Makara).
   - **Combined total sea height + short-period chop:** Scores total combined sea height `max(ecmwfWaveHeight, mfwamWaveHeight, waveHeight)` alongside steep short-period wind-wave chop using `max(seaPen, chopPen) + 0.35 * min(seaPen, chopPen)` so a 1.5–2.2 m combined sea is never hidden by splitting energy across chop and swell, while avoiding double-counting pure wind chop.
   - **Cook Strait rip / overfalls:** Adds a rip penalty whenever tidal current opposes wave/wind propagation (`> 105°`), critical around Karori Rip and Hunter Bank.
   - **Small-boat safety ceilings:** Hard caps prevent a good tide or steady barometer from masking unsafe seas (all thresholds scale smoothly with the **Model Lab** wind/swell sliders if you fish from a larger hardtop boat):
     - Effective wind `≥ 20 kt` (or gusts `≥ 28 kt`) → capped at **`14`** (`Rough / Stay Ashore`)
     - Effective wind `≥ 15.5 kt` (or gusts `≥ 22 kt`) → capped at **`24`** (`Rough / Stay Ashore`)
     - Effective wind `≥ 13 kt` (or gusts `≥ 19 kt`) → capped at **`34`** (`Rough`)
     - Effective wind `≥ 11 kt` → capped at **`44`** (`Rough / Caution`)
     - Effective wind `≥ 9 kt` → capped at **`58`** (`Marginal / Lumpy`)
     - Effective total sea `≥ 2.2 m` (or chop `≥ 1.6 m`) → capped at **`26`**
     - Effective total sea `≥ 1.7 m` (or chop `≥ 1.2 m`) → capped at **`42`**
     - Effective total sea `≥ 1.35 m` (or chop `≥ 0.95 m`) → capped at **`54`**
     - Effective total sea `≥ 1.00 m` → capped at **`64`** (reserving `Good 65+` for `< 1.0 m` effective sea, matching MetService's `7–10 Good` definition)

2. **Drift & Bite Conditions (`0–100`)**
   - **Bottom-holding drift:** Penalizes tidal currents exceeding each mark's practical holding threshold (`1.5 kt` at deep 78m Rise, `1.7–1.9 kt` at Hunter Bank / Makara / Karori Light) plus boat windage above `8 kt`.
   - **Tidal movement:** Gentle-to-moderate rising/falling flow gets a small bonus over dead slack water.
   - **Barometric pressure & 6 h trend:** Rapid drops (`≤ -3.5 hPa / 6 h`) or deep lows (`< 1002 hPa`) warn of approaching Cook Strait fronts; steady high pressure gives a small bonus.
   - **Active rain squalls:** Penalizes heavy rain falling on the boat (historical inland rain runoff is **not** penalized in fishing mode).

3. **Safety-Gated Overall Score & 3-Hour Sustained Trip Windows**
   - Hourly overall score combines `min(seaComfort, fishability) * 0.65 + (seaComfort * 0.72 + fishability * 0.28) * 0.35`, strictly gated so `overall ≤ seaComfort` whenever `seaComfort < 45` (and `≤ seaComfort + 4` otherwise).
   - **Daily cards require a sustained 3-hour boating window (`05:00–19:00 NZ`):** Rather than picking an isolated 1-hour frontal wind-shift lull between 25 kt gales, every candidate daylight hour is evaluated across its 3-hour window `[t-1, t, t+1]` via `min(minWin + 8, round(minWin * 0.65 + avgWin * 0.35))`. A day only scores well if there is a realistic multi-hour window to get out, fish, and return safely.

### Why Our Fishing Score Can Differ From MetService NZ's 1–10 Boating Rating

Every fishing mark includes a direct **`MetService Boating ↗`** link for one-click cross-checking. Even though our sea-comfort thresholds are calibrated against MetService NZ (`1–3 Bad`, `4–6 OK`, `7–10 Good`), a MetService `8 - Good` will not always translate mechanically to `80–89` on our daily cards for four intentional reasons:

1. **Daylight-only trip windows (`05:00–19:00 NZ`):** MetService's daily summary reflects the best 3-hour slot across all 24 hours — including middle-of-the-night lulls (e.g., `2:00 AM`). Our 7-day strip only scores **daylight fishing hours** (you can still scrub to night hours on the hourly chart).
2. **Sustained 3-hour window vs. single-hour peak:** A brief 1-hour peak might score `76` (which rounds to `8/10` on the hourly `Boating eq.` readout), while the day card reports the more conservative 3-hour sustained trip window (e.g., `67`) if the adjacent hours are breezier.
3. **Fishing drift & Cook Strait tidal currents:** MetService's Boating Rating evaluates **wind and waves only** (can a boat safely cruise?). Our Fishing score also accounts for **bottom-holding tidal current** from Mercator Currents — a calm `6 kt` morning with a `3.5 kt` Cook Strait tidal surge is comfortable for boating (`seaComfort` stays decent) but miserable for holding bottom with ledger rigs, pulling the overall fishing score down.
4. **Stricter `80+` (Epic) threshold & model spread:** MetService heavily weights sustained wind (rating `3–4 kt` wind with `0.9–1.0 m` sea as `8 - Good`). Our model deducts more for gusts (`> 1.25×` wind) and `0.7–1.0 m` sea/chop, reserving **`80–100` (Epic)** for genuinely glassy conditions (`< 5 kt` wind, gusts `< 10 kt`, `< 0.7 m` sea, manageable drift). In addition, DonDive uses **ECMWF IFS / WAM 9 km**, whereas MetService Boating uses **MetOcean Solutions** — local timing and wind speed around Cook Strait fronts can differ slightly between models.

---

## Preconfigured Locations

### Diving Sites (`?mode=diving`)
- **Pencarrow Lighthouse** (Wellington Harbour Entrance · East — faces SSW 205°, Hutt River + Wainuiomata/Pencarrow catchments)
- **Taputeranga / Island Bay** (Wellington South Coast — faces S 185°, Wellington South + Hutt catchments)
- **Breaker Bay / Barrett Reef** (Wellington Harbour Entrance — faces SSE 165°, Hutt + Wainuiomata catchments; matches original `dondive` SwellMap coordinates)
- **Tora Coast** (South Wairarapa — faces SE 125°, Awhea River + Haurangi catchments)
- **Makara / Boom Rock** (Wellington West Coast — faces WNW 295°, sheltered when southerlies blow out the South Coast)

### Cook Strait Boat Fishing Marks (`?mode=fishing`)
- **78m Rise** (`41°01.3′S, 174°39.9′E`, ~78–110 m — open Cook Strait offshore bank WNW of Mana Island)
- **Hunter Bank** (`40°58.1′S, 174°49.0′E`, 15–80 m — steep offshore pinnacle between Kapiti & Mana Islands)
- **Karori Light** (`41°20.7′S, 174°39.1′E`, 15–60 m — exposed SW Cook Strait corner & Karori Rip)
- **Makara** (`41°12.9′S, 174°41.1′E`, 10–50 m — Makara launch, fenceline reef & Boom Rock approaches)

Custom spots added via `+ Custom Spot` and Model Lab slider tweaks are saved **locally in your browser (`localStorage`)** — they never modify the shared default locations for other visitors.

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
