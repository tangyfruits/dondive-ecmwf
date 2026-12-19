#!/usr/bin/env python3
"""
DonDive ECMWF + GWRC Live Gauges — Standalone Python CLI Explorer (stdlib only)

Combines:
  - GWRC Hilltop Live Gauges (past 14d physical rainfall & river flow in m³/s)
  - ECMWF IFS 9 km (wind, gusts, and 7-day forecast catchment rain)
  - ECMWF WAM 9 km (total wave height, period, direction)
  - MFWAM 9 km (ECMWF-wind-forced wind-wave chop vs primary swell partition)
  - Mercator / Météo-France 9 km (ocean currents, SST, sea level / tides)

Usage:
  python3 tools/ecmwf_probe.py                    # Pencarrow Lighthouse (GWRC + ECMWF)
  python3 tools/ecmwf_probe.py --site tora        # Tora Coast
  python3 tools/ecmwf_probe.py --no-gwrc          # ECMWF-only (for comparison)
  python3 tools/ecmwf_probe.py --all              # Compare all configured sites
  python3 tools/ecmwf_probe.py --json out.json    # Export hourly scored dataset
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any

FORECAST_BASE = "https://api.open-meteo.com/v1/forecast"
MARINE_BASE   = "https://marine-api.open-meteo.com/v1/marine"
HILLTOP_BASE  = "https://hilltop.gw.govt.nz/Data.hts"
KMH_TO_KT     = 1.0 / 1.852

SITES: dict[str, dict[str, Any]] = {
    "pencarrow": {
        "name": "Pencarrow Lighthouse",
        "site_lat": -41.360, "site_lon": 174.848,
        "marine_lat": -41.380, "marine_lon": 174.848,
        "exposure_bearing": 205, "exposure_half_angle": 68,
        "min_swell_diffraction": 0.25, "min_wind_shelter": 0.30,
        "runoff_half_life_h": 42, "swell_stir_half_life_h": 26,
        "rain_sensitivity_mm": 34,
        "plume_from_bearing": 335, "plume_sensitivity": 0.38,
        "catchments": [
            {"name": "Hutt River / Harbour Outflow",  "lat": -41.130, "lon": 175.090, "weight": 0.55},
            {"name": "Wainuiomata / Pencarrow Hills", "lat": -41.300, "lon": 174.960, "weight": 0.45},
        ],
        "gwrc_rain": [
            {"site": "Hutt River at Kaitoke Headworks",       "label": "Kaitoke (Hutt)",     "weight": 0.45},
            {"site": "Hutt River at Shandon Golf Club",       "label": "Shandon (L.Hutt)",   "weight": 0.20},
            {"site": "Wainuiomata River at Wainui Reservoir", "label": "Wainuiomata Res.",   "weight": 0.35},
        ],
        "gwrc_flow": [
            {"site": "Hutt River at Taita Gorge",             "label": "Hutt River",         "weight": 0.70, "base": 18.0, "dirty": 65.0},
            {"site": "Wainuiomata River at Leonard Wood Park", "label": "Wainuiomata River", "weight": 0.30, "base": 3.0,  "dirty": 12.0},
        ],
    },
    "taputeranga": {
        "name": "Taputeranga / Island Bay",
        "site_lat": -41.351, "site_lon": 174.773,
        "marine_lat": -41.375, "marine_lon": 174.785,
        "exposure_bearing": 185, "exposure_half_angle": 62,
        "min_swell_diffraction": 0.22, "min_wind_shelter": 0.28,
        "runoff_half_life_h": 36, "swell_stir_half_life_h": 24,
        "rain_sensitivity_mm": 36,
        "plume_from_bearing": 105, "plume_sensitivity": 0.25,
        "catchments": [
            {"name": "Wellington South / Owhiro", "lat": -41.315, "lon": 174.755, "weight": 0.50},
            {"name": "Hutt Valley / Rimutaka",    "lat": -41.150, "lon": 175.080, "weight": 0.50},
        ],
        "gwrc_rain": [
            {"site": "Wellington at Te Papa",           "label": "Te Papa (City)", "weight": 0.50},
            {"site": "Hutt River at Kaitoke Headworks", "label": "Kaitoke (Hutt)", "weight": 0.50},
        ],
        "gwrc_flow": [
            {"site": "Hutt River at Taita Gorge",       "label": "Hutt River",     "weight": 1.00, "base": 20.0, "dirty": 75.0},
        ],
    },
    "breaker-bay": {
        "name": "Breaker Bay / Barrett Reef",
        "site_lat": -41.335, "site_lon": 174.832,
        "marine_lat": -41.360, "marine_lon": 174.854,
        "exposure_bearing": 165, "exposure_half_angle": 60,
        "min_swell_diffraction": 0.24, "min_wind_shelter": 0.30,
        "runoff_half_life_h": 42, "swell_stir_half_life_h": 26,
        "rain_sensitivity_mm": 32,
        "plume_from_bearing": 15, "plume_sensitivity": 0.35,
        "catchments": [
            {"name": "Hutt River Catchment",      "lat": -41.130, "lon": 175.090, "weight": 0.65},
            {"name": "Wainuiomata / Orongorongo", "lat": -41.280, "lon": 174.960, "weight": 0.35},
        ],
        "gwrc_rain": [
            {"site": "Hutt River at Kaitoke Headworks",       "label": "Kaitoke (Hutt)",   "weight": 0.55},
            {"site": "Hutt River at Shandon Golf Club",       "label": "Shandon (L.Hutt)", "weight": 0.20},
            {"site": "Wainuiomata River at Wainui Reservoir", "label": "Wainuiomata Res.", "weight": 0.25},
        ],
        "gwrc_flow": [
            {"site": "Hutt River at Taita Gorge",             "label": "Hutt River",       "weight": 0.80, "base": 18.0, "dirty": 65.0},
            {"site": "Wainuiomata River at Leonard Wood Park", "label": "Wainuiomata",     "weight": 0.20, "base": 3.0,  "dirty": 12.0},
        ],
    },
    "tora": {
        "name": "Tora Coast",
        "site_lat": -41.520, "site_lon": 175.505,
        "marine_lat": -41.540, "marine_lon": 175.535,
        "exposure_bearing": 125, "exposure_half_angle": 70,
        "min_swell_diffraction": 0.26, "min_wind_shelter": 0.25,
        "runoff_half_life_h": 54, "swell_stir_half_life_h": 28,
        "rain_sensitivity_mm": 32,
        "plume_from_bearing": 310, "plume_sensitivity": 0.20,
        "catchments": [
            {"name": "Awhea River / Tora Hills",  "lat": -41.460, "lon": 175.430, "weight": 0.70},
            {"name": "Haurangi / East Wairarapa", "lat": -41.410, "lon": 175.310, "weight": 0.30},
        ],
        "gwrc_rain": [
            {"site": "Awhea at Stoney Creek",    "label": "Awhea (Stoney Crk)", "weight": 0.70},
            {"site": "Pahaoa River at Hinakura", "label": "Pahaoa (Hinakura)",  "weight": 0.30},
        ],
        "gwrc_flow": [],
    },
    "makara": {
        "name": "Makara / Boom Rock",
        "site_lat": -41.215, "site_lon": 174.700,
        "marine_lat": -41.215, "marine_lon": 174.655,
        "exposure_bearing": 295, "exposure_half_angle": 62,
        "min_swell_diffraction": 0.20, "min_wind_shelter": 0.26,
        "runoff_half_life_h": 30, "swell_stir_half_life_h": 22,
        "rain_sensitivity_mm": 42,
        "plume_from_bearing": 120, "plume_sensitivity": 0.15,
        "catchments": [
            {"name": "Makara Stream / West Hills", "lat": -41.235, "lon": 174.745, "weight": 1.00},
        ],
        "gwrc_rain": [
            {"site": "Kaiwharawhara Stream at Karori Reservoir", "label": "Karori Reservoir", "weight": 1.00},
        ],
        "gwrc_flow": [],
    },
}


def fetch_json(url: str) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": "DonDive-ECMWF-Probe/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_hilltop_gauge(site_name: str, measurement: str, method: str) -> dict[str, Any]:
    qs = urllib.parse.urlencode({
        "Service": "Hilltop", "Request": "GetData",
        "Site": site_name, "Measurement": measurement,
        "TimeInterval": "P14D", "Method": method, "Interval": "1 hour",
    }, quote_via=urllib.parse.quote)
    url = f"{HILLTOP_BASE}?{qs}"
    req = urllib.request.Request(url, headers={"User-Agent": "DonDive-ECMWF-Probe/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=18) as r:
            raw = r.read()
            if raw[:2] == b"\x1f\x8b":
                raw = gzip.decompress(raw)
            root = ET.fromstring(raw.decode("utf-8", errors="replace"))
        if root.findtext(".//Error"):
            return {"ok": False, "by_hour": {}}
        by_hour: dict[str, float] = {}
        latest = peak = None
        for e in root.findall(".//E"):
            t = e.findtext("T")
            v = e.findtext("I1")
            if not t or v is None:
                continue
            fv = float(v)
            by_hour[f"{t[:13]}:00"] = fv
            latest = fv
            peak = fv if peak is None else max(peak, fv)
        return {
            "ok": bool(by_hour),
            "by_hour": by_hour,
            "latest": latest,
            "peak": peak,
            "sum": round(sum(by_hour.values()), 1),
        }
    except Exception:
        return {"ok": False, "by_hour": {}}


def angle_diff(a: float, b: float) -> float:
    return abs(((a - b) % 360 + 540) % 360 - 180)


def bearing_to_compass(deg: float | None) -> str:
    if deg is None:
        return "—"
    dirs = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"]
    return dirs[int(round(((deg % 360) + 360) % 360 / 22.5)) % 16]


def directional_exposure(incoming: float | None, site_bearing: float, half_angle: float, min_floor: float) -> float:
    if incoming is None:
        return 0.7
    diff = angle_diff(incoming, site_bearing)
    if diff <= half_angle * 0.5:
        return 1.0
    if diff >= 180 - half_angle * 0.35:
        return min_floor
    t = (diff - half_angle * 0.5) / ((180 - half_angle * 0.35) - half_angle * 0.5)
    ease = 0.5 * (1 + math.cos(math.pi * max(0.0, min(1.0, t))))
    return min_floor + (1 - min_floor) * ease


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def est_vis_label(vis: int) -> str:
    if vis >= 85: return "10-15+m"
    if vis >= 70: return "6-10m"
    if vis >= 52: return "3-6m"
    if vis >= 32: return "1.5-3m"
    return "<1.5m"


def fetch_and_score(site_key: str, use_gwrc: bool = True) -> dict[str, Any]:
    site = SITES[site_key]
    points = [(site["site_lat"], site["site_lon"])] + [
        (c["lat"], c["lon"]) for c in site["catchments"]
    ]
    atmos_qs = urllib.parse.urlencode({
        "latitude": ",".join(f"{lat:.4f}" for lat, _ in points),
        "longitude": ",".join(f"{lon:.4f}" for _, lon in points),
        "models": "ecmwf_ifs",
        "hourly": "wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,rain",
        "wind_speed_unit": "kn",
        "past_days": 14,
        "forecast_days": 7,
        "timezone": "Pacific/Auckland",
    })
    marine_qs = urllib.parse.urlencode({
        "latitude": f"{site['marine_lat']:.4f}",
        "longitude": f"{site['marine_lon']:.4f}",
        "cell_selection": "sea",
        "models": "ecmwf_wam,meteofrance_wave,meteofrance_currents",
        "hourly": ",".join([
            "wave_height", "wave_period", "wave_direction",
            "wind_wave_height", "wind_wave_period", "wind_wave_direction",
            "swell_wave_height", "swell_wave_period", "swell_wave_direction",
            "ocean_current_velocity", "ocean_current_direction",
            "sea_surface_temperature", "sea_level_height_msl",
        ]),
        "past_days": 3,
        "forecast_days": 7,
        "timezone": "Pacific/Auckland",
    })

    atmos_raw = fetch_json(f"{FORECAST_BASE}?{atmos_qs}")
    atmos_list = atmos_raw if isinstance(atmos_raw, list) else [atmos_raw]
    site_w = atmos_list[0]
    catch_ws = atmos_list[1:]
    marine = fetch_json(f"{MARINE_BASE}?{marine_qs}")

    gwrc_rain_data = []
    gwrc_flow_data = []
    if use_gwrc:
        for g in site.get("gwrc_rain", []):
            res = fetch_hilltop_gauge(g["site"], "Rainfall", "Total")
            if res["ok"]:
                gwrc_rain_data.append({**g, **res})
        for fg in site.get("gwrc_flow", []):
            res = fetch_hilltop_gauge(fg["site"], "Flow", "Average")
            if res["ok"]:
                gwrc_flow_data.append({**fg, **res})

    mh = marine.get("hourly", {})
    marine_by_time: dict[str, dict[str, float | None]] = {}
    for i, t in enumerate(mh.get("time", [])):
        cur_kmh = mh.get("ocean_current_velocity_meteofrance_currents", [None])[i]
        marine_by_time[t] = {
            "wave_h": mh.get("wave_height_ecmwf_wam", [None])[i],
            "wave_t": mh.get("wave_period_ecmwf_wam", [None])[i],
            "wave_d": mh.get("wave_direction_ecmwf_wam", [None])[i],
            "ww_h":   mh.get("wind_wave_height_meteofrance_wave", [None])[i],
            "ww_t":   mh.get("wind_wave_period_meteofrance_wave", [None])[i],
            "ww_d":   mh.get("wind_wave_direction_meteofrance_wave", [None])[i],
            "sw_h":   mh.get("swell_wave_height_meteofrance_wave", [None])[i],
            "sw_t":   mh.get("swell_wave_period_meteofrance_wave", [None])[i],
            "sw_d":   mh.get("swell_wave_direction_meteofrance_wave", [None])[i],
            "cur_kt": round(cur_kmh * KMH_TO_KT, 2) if cur_kmh is not None else None,
            "cur_d":  mh.get("ocean_current_direction_meteofrance_currents", [None])[i],
            "sst":    mh.get("sea_surface_temperature_meteofrance_currents", [None])[i],
        }

    ah = site_w.get("hourly", {})
    times = ah.get("time", [])
    total_w = sum(c["weight"] for c in site["catchments"]) or 1.0
    rain_decay = 0.5 ** (1.0 / site["runoff_half_life_h"])
    stir_decay = 0.5 ** (1.0 / site["swell_stir_half_life_h"])

    decayed_rain = 0.0
    decayed_river = 0.0
    decayed_stir = 0.0
    rain_series: list[float] = []
    gwrc_14d_sum = 0.0
    ecmwf_14d_sum = 0.0
    rows: list[dict[str, Any]] = []

    for idx, t in enumerate(times):
        ecmwf_r = sum(
            (catch_ws[ci]["hourly"]["precipitation"][idx] or 0.0) * (c["weight"] / total_w)
            for ci, c in enumerate(site["catchments"])
        )
        g_sum, g_w = 0.0, 0.0
        for g in gwrc_rain_data:
            if t in g["by_hour"]:
                g_sum += g["by_hour"][t] * g["weight"]
                g_w += g["weight"]
        if g_w > 0:
            c_rain = g_sum / g_w
            gwrc_14d_sum += c_rain
            ecmwf_14d_sum += ecmwf_r
        else:
            c_rain = ecmwf_r

        f_exc, f_w = 0.0, 0.0
        for fg in gwrc_flow_data:
            if t in fg["by_hour"]:
                val = fg["by_hour"][t]
                span = max(1.0, fg["dirty"] - fg["base"])
                f_exc += max(0.0, (val - fg["base"]) / span) * fg["weight"]
                f_w += fg["weight"]
        river_exc = (f_exc / f_w) if f_w > 0 else 0.0

        rain_series.append(c_rain)
        decayed_rain = decayed_rain * rain_decay + c_rain
        decayed_river = max(decayed_river * rain_decay, river_exc)
        rain_72h = sum(rain_series[max(0, idx - 71): idx + 1])

        w_kt = ah["wind_speed_10m"][idx] or 0.0
        g_kt = ah["wind_gusts_10m"][idx] or w_kt
        w_d  = ah["wind_direction_10m"][idx]

        m = marine_by_time.get(t)
        w_exp = directional_exposure(w_d, site["exposure_bearing"], site["exposure_half_angle"], site["min_wind_shelter"])
        sw_exp = directional_exposure(
            (m["sw_d"] if m and m["sw_d"] is not None else (m["wave_d"] if m else None)),
            site["exposure_bearing"], site["exposure_half_angle"], site["min_swell_diffraction"],
        )

        raw_sw_h = (m["sw_h"] if m and m["sw_h"] is not None else (m["wave_h"] if m and m["wave_h"] is not None else 0.0))
        raw_sw_t = (m["sw_t"] if m and m["sw_t"] is not None else (m["wave_t"] if m and m["wave_t"] is not None else 8.0))
        eff_sw_h = raw_sw_h * sw_exp
        norm_power = (eff_sw_h ** 2 * max(raw_sw_t, 4.0)) / 10.0
        decayed_stir = decayed_stir * stir_decay + norm_power * (1 - stir_decay)

        if not m or m["wave_h"] is None:
            continue

        # Calmness
        eff_wind = (w_kt * 0.72 + g_kt * 0.28) * w_exp
        p_wind = clamp((eff_wind / 16.0) ** 1.55 * 30, 0, 48)
        ww_exp = directional_exposure(m["ww_d"] or w_d, site["exposure_bearing"], site["exposure_half_angle"], site["min_wind_shelter"])
        ww_h = (m["ww_h"] or 0.0) * ww_exp
        ww_t = m["ww_t"] or 4.5
        steep = ww_h / (1.56 * ww_t * ww_t) if ww_t > 0.5 else 0.0
        p_ww = clamp(ww_h * 18 + max(0.0, (steep - 0.015) * 320), 0, 36)

        surge_h = max(eff_sw_h, (m["wave_h"] or 0.0) * max(sw_exp, 0.45) * 0.75)
        per_mult = 1 + (raw_sw_t - 10) * 0.06 if raw_sw_t >= 11 else 1.0
        p_swell = clamp(((surge_h * per_mult) / 1.5) ** 1.6 * 30, 0, 46)

        cur_kt = m["cur_kt"] or 0.0
        opp = 0.0
        if m["cur_d"] is not None and m["wave_d"] is not None:
            opp_ang = angle_diff((m["wave_d"] + 180) % 360, m["cur_d"])
            if opp_ang > 110:
                opp = (opp_ang - 110) / 70.0
        p_cur = clamp(clamp(max(0.0, cur_kt - 0.5) * 10, 0, 14) + clamp(opp * cur_kt * max(0.3, m["wave_h"] or 0.5) * 8, 0, 14), 0, 22)
        calm = int(clamp(round(100 - (p_wind + p_ww + p_swell + p_cur)), 0, 100))

        # Visibility
        p_rain = clamp(65 * (1 - math.exp(-(decayed_rain / site["rain_sensitivity_mm"]) * 1.15)), 0, 64)
        p_river = clamp(58 * (1 - math.exp(-decayed_river * 1.05)), 0, 58)
        p_runoff = clamp(max(p_rain, p_river * 0.85 + p_rain * 0.25), 0, 64)
        p_stir = clamp((decayed_stir ** 0.9) * 16, 0, 42)
        p_plume = 0.0
        eff_runoff = max(decayed_rain, decayed_river * 28.0)
        if eff_runoff > 3 and m["cur_d"] is not None:
            plume_push = (site["plume_from_bearing"] + 180) % 360
            align = math.cos(math.radians(angle_diff(m["cur_d"], plume_push)))
            p_plume = clamp(align * 14 * site["plume_sensitivity"] * 4 * clamp(eff_runoff / 25, 0.2, 1.0), -6, 14)
        p_surf = clamp(max(0.0, eff_sw_h - 0.6) * 8 + max(0.0, ww_h - 0.5) * 6, 0, 14)
        vis = int(clamp(round(100 - (p_runoff + p_stir + p_plume + p_surf)), 0, 100))

        overall = int(clamp(round(0.5 * min(calm, vis) + 0.5 * (0.5 * calm + 0.5 * vis)), 0, 100))
        rows.append({
            "time": t, "date": t[:10], "hour": int(t[11:13]),
            "overall": overall, "calm": calm, "vis": vis, "vis_est": est_vis_label(vis),
            "wind_kt": round(w_kt, 1), "wind_dir": bearing_to_compass(w_d),
            "wave_m": round(m["wave_h"], 2), "swell_m": round(m["sw_h"] or 0.0, 2),
            "swell_s": round(m["sw_t"] or 0.0, 1), "ww_m": round(m["ww_h"] or 0.0, 2),
            "cur_kt": round(cur_kt, 2), "cur_dir": bearing_to_compass(m["cur_d"]),
            "rain_72h_mm": round(rain_72h, 1), "rain_load_mm": round(decayed_rain, 1),
            "river_pulse": round(decayed_river, 2), "sst_c": m["sst"],
        })

    return {
        "site": site["name"], "site_key": site_key,
        "gwrc_rain": [{k: g[k] for k in ("label", "sum")} for g in gwrc_rain_data],
        "gwrc_flow": [{k: f[k] for k in ("label", "latest", "peak")} for f in gwrc_flow_data],
        "gwrc_14d_rain_mm": round(gwrc_14d_sum, 1),
        "ecmwf_14d_rain_mm": round(ecmwf_14d_sum, 1),
        "rows": rows,
    }


def print_report(result: dict[str, Any]) -> None:
    src = "GWRC Live + ECMWF 9km" if (result["gwrc_rain"] or result["gwrc_flow"]) else "ECMWF 9km only"
    print(f"\n═══ {result['site']} ({src}) ═══")
    if result["gwrc_rain"]:
        gauges = " · ".join(f"{g['label']}: {g['sum']}mm" for g in result["gwrc_rain"])
        print(f"  GWRC 14d rain: {gauges} (weighted {result['gwrc_14d_rain_mm']}mm vs ECMWF {result['ecmwf_14d_rain_mm']}mm)")
    if result["gwrc_flow"]:
        flows = " · ".join(f"{f['label']}: {f['latest']:.1f} m³/s (14d peak {f['peak']:.1f})" for f in result["gwrc_flow"])
        print(f"  GWRC river flow: {flows}")

    by_day: dict[str, list[dict[str, Any]]] = {}
    for r in result["rows"]:
        if 6 <= r["hour"] <= 19:
            by_day.setdefault(r["date"], []).append(r)

    header = f"{'Date':<11} {'Best':<6} {'Score':>5} {'Calm':>5} {'Vis':>4} {'EstViz':<8} {'Wind':<10} {'Wave/Sw':<12} {'Curr':<9} {'72hRain':>7} {'Load':>6}"
    print(header)
    print("-" * len(header))
    for date, day_rows in list(by_day.items())[-8:]:
        best = max(day_rows, key=lambda x: x["overall"])
        print(
            f"{date:<11} {best['hour']:02d}:00  {best['overall']:>5} {best['calm']:>5} {best['vis']:>4} "
            f"{best['vis_est']:<8} {best['wind_kt']:>4.0f}kt {best['wind_dir']:<3} "
            f"{best['wave_m']:.1f}m/{best['swell_m']:.1f}m   {best['cur_kt']:.1f}kt {best['cur_dir']:<3} "
            f"{best['rain_72h_mm']:>6.1f}  {best['rain_load_mm']:>5.1f}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="DonDive ECMWF + GWRC Live Gauges CLI")
    parser.add_argument("--site", choices=list(SITES.keys()), default="pencarrow")
    parser.add_argument("--all", action="store_true", help="Run all configured NZ dive sites")
    parser.add_argument("--no-gwrc", action="store_true", help="Use ECMWF rainfall only (skip GWRC Hilltop)")
    parser.add_argument("--json", metavar="FILE", help="Write full hourly scored JSON to file")
    args = parser.parse_args()

    keys = list(SITES.keys()) if args.all else [args.site]
    outputs = []
    for k in keys:
        res = fetch_and_score(k, use_gwrc=not args.no_gwrc)
        print_report(res)
        outputs.append(res)

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(outputs if args.all else outputs[0], f, indent=2)
        print(f"\nSaved JSON output to {args.json}")


if __name__ == "__main__":
    main()
