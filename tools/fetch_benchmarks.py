#!/usr/bin/env python3
"""
Fetch SwellMap (1-10 boating rating) and MetService NZ (1-10 boating rating)
reference snapshots for all preconfigured DonDive diving & fishing sites.

Writes a compact static JSON snapshot to data/benchmarks-latest.json so the
GitHub Pages frontend can display side-by-side comparison scores without CORS
restrictions, refreshed hourly by GitHub Actions alongside GWRC live gauges.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "data" / "benchmarks-latest.json"

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

# All 9 built-in sites (5 diving + 4 fishing), matching js/sites.js
SITES = [
    # Diving sites
    {
        "id": "pencarrow",
        "swellmapLat": -41.365,
        "swellmapLon": 174.845,
        "msRegion": "kapiti-wellington",
        "msSlug": "five-mile-reef",
        "msName": "Five Mile Reef",
        "msNearest": True,
    },
    {
        "id": "taputeranga",
        "swellmapLat": -41.360,
        "swellmapLon": 174.775,
        "msRegion": "kapiti-wellington",
        "msSlug": "owhiro-bay",
        "msName": "Ōwhiro Bay",
        "msNearest": True,
    },
    {
        "id": "breaker-bay",
        "swellmapLat": -41.347,
        "swellmapLon": 174.854,
        "msRegion": "kapiti-wellington",
        "msSlug": "five-mile-reef",
        "msName": "Five Mile Reef",
        "msNearest": True,
    },
    {
        "id": "tora",
        "swellmapLat": -41.515,
        "swellmapLon": 175.535,
        "msRegion": "kapiti-wellington",
        "msSlug": "cape-palliser",
        "msName": "Cape Palliser",
        "msNearest": True,
    },
    {
        "id": "makara",
        "swellmapLat": -41.215,
        "swellmapLon": 174.660,
        "msRegion": "kapiti-wellington",
        "msSlug": "makara",
        "msName": "Mākara",
        "msNearest": False,
    },
    # Fishing marks
    {
        "id": "78m-rise",
        "swellmapLat": -41.022,
        "swellmapLon": 174.664,
        "msRegion": "kapiti-wellington",
        "msSlug": "78-metre-rise",
        "msName": "78 Metre Rise",
        "msNearest": False,
    },
    {
        "id": "hunter-bank",
        "swellmapLat": -40.969,
        "swellmapLon": 174.816,
        "msRegion": "kapiti-wellington",
        "msSlug": "hunter-bank",
        "msName": "Hunter Bank",
        "msNearest": False,
    },
    {
        "id": "karori-light",
        "swellmapLat": -41.355,
        "swellmapLon": 174.640,
        "msRegion": "kapiti-wellington",
        "msSlug": "karori-light",
        "msName": "Karori Light",
        "msNearest": False,
    },
    {
        "id": "makara-fish",
        "swellmapLat": -41.215,
        "swellmapLon": 174.650,
        "msRegion": "kapiti-wellington",
        "msSlug": "makara",
        "msName": "Mākara",
        "msNearest": False,
    },
]


def http_get(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json, text/html;q=0.9, */*;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fetch_swellmap(lat: float, lon: float) -> dict:
    url = f"https://www.swellmap.com/boat-forecasts/new-zealand/on-demand?lon={lon:.3f}&lat={lat:.3f}&dataset=ECMWF"
    html = http_get(url)
    match = re.search(r'id="__NEXT_DATA__"[^>]*>(.*?)</script>', html)
    if not match:
        raise ValueError("Missing __NEXT_DATA__ in SwellMap response")

    payload = json.loads(match.group(1))
    fd = (
        payload.get("props", {})
        .get("pageProps", {})
        .get("initialState", {})
        .get("forecast", {})
        .get("forecastData")
        or {}
    )
    times = fd.get("time") or []
    ratings = fd.get("rating") or []
    winds = fd.get("wind_sp") or []
    gusts = fd.get("wind_gust") or []
    seas = fd.get("sea") or []
    chops = fd.get("chop") or []

    slots = []
    for i, ts in enumerate(times):
        if not isinstance(ts, str) or len(ts) < 12:
            continue
        r = ratings[i] if i < len(ratings) else None
        if not isinstance(r, (int, float)):
            continue
        date_str = f"{ts[0:4]}-{ts[4:6]}-{ts[6:8]}"
        hour_int = int(ts[8:10])
        slot = {
            "date": date_str,
            "hour": hour_int,
            "rating": round(float(r), 1),
        }
        if i < len(winds) and isinstance(winds[i], (int, float)):
            slot["windKt"] = round(float(winds[i]))
        if i < len(gusts) and isinstance(gusts[i], (int, float)):
            slot["gustKt"] = round(float(gusts[i]))
        if i < len(seas) and isinstance(seas[i], (int, float)):
            slot["seaM"] = round(float(seas[i]), 2)
        if i < len(chops) and isinstance(chops[i], (int, float)):
            slot["chopM"] = round(float(chops[i]), 2)
        slots.append(slot)

    return {
        "ok": len(slots) > 0,
        "url": url,
        "slots": slots,
    }


def fetch_metservice(region: str, slug: str, name: str, is_nearest: bool) -> dict:
    api_url = f"https://www.metservice.com/publicData/webdata/marine/regions/{region}/boating/locations/{slug}"
    page_url = f"https://www.metservice.com/marine/regions/{region}/boating/locations/{slug}"
    raw = json.loads(http_get(api_url))

    mods = (
        raw.get("layout", {})
        .get("primary", {})
        .get("slots", {})
        .get("main", {})
        .get("modules", [])
    )
    table_mod = next((m for m in mods if m.get("name") == "table-forecast"), None)
    if not table_mod:
        raise ValueError(f"No table-forecast module for MetService {slug}")

    slots = []
    for day in table_mod.get("days") or []:
        cols = day.get("table", {}).get("columns") or []
        for col in cols:
            boating = col.get("boating")
            date_iso = col.get("date")
            if not boating or not date_iso or len(date_iso) < 13:
                continue
            text = str(boating.get("text") or "").strip()
            m = re.match(r"(\d+)\s*-\s*(.+)", text)
            if not m:
                continue
            rating_num = int(m.group(1))
            rating_lbl = m.group(2).strip()
            date_str = date_iso[:10]
            hour_int = int(date_iso[11:13])

            slot = {
                "date": date_str,
                "hour": hour_int,
                "rating": rating_num,
                "label": rating_lbl,
            }
            wind_obj = col.get("wind")
            if isinstance(wind_obj, dict) and wind_obj.get("text"):
                slot["wind"] = str(wind_obj["text"]).strip()
            if col.get("gust"):
                slot["gust"] = str(col["gust"]).strip()
            if col.get("sea"):
                slot["sea"] = str(col["sea"]).strip()
            if col.get("chopHeight"):
                slot["chop"] = str(col["chopHeight"]).strip()
            slots.append(slot)

    return {
        "ok": len(slots) > 0,
        "locationName": raw.get("location", {}).get("label") or name,
        "isNearest": is_nearest,
        "url": page_url,
        "slots": slots,
    }


def main() -> int:
    prev_sites = {}
    if OUT_PATH.exists():
        try:
            prev_sites = json.loads(OUT_PATH.read_text(encoding="utf-8")).get("sites", {})
        except Exception:
            prev_sites = {}

    ms_cache: dict[tuple[str, str], dict] = {}
    result_sites: dict[str, dict] = {}
    ok_sm = 0
    ok_ms = 0

    for cfg in SITES:
        sid = cfg["id"]
        entry: dict = {}

        # 1. SwellMap On-Demand (exact lat/lon)
        try:
            sm = fetch_swellmap(cfg["swellmapLat"], cfg["swellmapLon"])
            entry["swellmap"] = sm
            if sm["ok"]:
                ok_sm += 1
        except Exception as exc:
            print(f"[warn] SwellMap failed for {sid}: {exc}", file=sys.stderr)
            prev_sm = prev_sites.get(sid, {}).get("swellmap")
            entry["swellmap"] = prev_sm if prev_sm else {"ok": False, "error": str(exc), "slots": []}

        time.sleep(0.2)

        # 2. MetService Boating (deduplicated by region/slug)
        ms_key = (cfg["msRegion"], cfg["msSlug"])
        if ms_key in ms_cache:
            cached = dict(ms_cache[ms_key])
            cached["isNearest"] = cfg["msNearest"]
            entry["metservice"] = cached
            if cached.get("ok"):
                ok_ms += 1
        else:
            try:
                ms = fetch_metservice(cfg["msRegion"], cfg["msSlug"], cfg["msName"], cfg["msNearest"])
                ms_cache[ms_key] = ms
                entry["metservice"] = ms
                if ms["ok"]:
                    ok_ms += 1
            except Exception as exc:
                print(f"[warn] MetService failed for {sid} ({cfg['msSlug']}): {exc}", file=sys.stderr)
                prev_ms = prev_sites.get(sid, {}).get("metservice")
                entry["metservice"] = prev_ms if prev_ms else {"ok": False, "error": str(exc), "slots": []}
            time.sleep(0.2)

        result_sites[sid] = entry
        sm_n = len(entry["swellmap"].get("slots", []))
        ms_n = len(entry["metservice"].get("slots", []))
        print(f"  {sid:14s} | SwellMap: {sm_n:2d} slots | MetService ({cfg['msSlug']}): {ms_n:2d} slots")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sites": result_sites,
    }
    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"Wrote {OUT_PATH} ({size_kb:.1f} KB) — SwellMap {ok_sm}/{len(SITES)}, MetService {ok_ms}/{len(SITES)}")
    return 0 if (ok_sm > 0 or ok_ms > 0) else 1


if __name__ == "__main__":
    raise SystemExit(main())
