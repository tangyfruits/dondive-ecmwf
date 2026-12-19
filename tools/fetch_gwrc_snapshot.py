#!/usr/bin/env python3
"""
Fetch a 14-day hourly GWRC Hilltop gauge snapshot for all configured DonDive stations
and save it to data/gwrc-latest.json as a fast, zero-CORS fallback for the web app.
"""

from __future__ import annotations

import gzip
import json
import os
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

HILLTOP_BASE = "https://hilltop.gw.govt.nz/Data.hts"

GAUGES = [
    ("Hutt River at Kaitoke Headworks",          "Rainfall", "Total"),
    ("Hutt River at Shandon Golf Club",          "Rainfall", "Total"),
    ("Wainuiomata River at Wainui Reservoir",    "Rainfall", "Total"),
    ("Wellington at Te Papa",                    "Rainfall", "Total"),
    ("Awhea at Stoney Creek",                    "Rainfall", "Total"),
    ("Pahaoa River at Hinakura",                 "Rainfall", "Total"),
    ("Kaiwharawhara Stream at Karori Reservoir", "Rainfall", "Total"),
    ("Hutt River at Taita Gorge",                "Flow",     "Average"),
    ("Wainuiomata River at Leonard Wood Park",   "Flow",     "Average"),
]


def fetch_gauge(site: str, measurement: str, method: str) -> dict | None:
    qs = urllib.parse.urlencode({
        "Service": "Hilltop",
        "Request": "GetData",
        "Site": site,
        "Measurement": measurement,
        "TimeInterval": "P14D",
        "Method": method,
        "Interval": "1 hour",
    }, quote_via=urllib.parse.quote)
    url = f"{HILLTOP_BASE}?{qs}"
    req = urllib.request.Request(url, headers={"User-Agent": "DonDive-GWRC-Sync/1.0"})

    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                raw = r.read()
                if raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                root = ET.fromstring(raw.decode("utf-8", errors="replace"))
            if root.findtext(".//Error"):
                return None
            units = (root.findtext(".//ItemInfo/Units") or "").strip()
            series = []
            for e in root.findall(".//E"):
                t = e.findtext("T")
                v = e.findtext("I1")
                if not t or v is None:
                    continue
                series.append([f"{t[:13]}:00", round(float(v), 3)])
            if series:
                return {"site": site, "measurement": measurement, "units": units, "series": series}
        except Exception as exc:
            print(f"  retry {attempt + 1} for {site} ({measurement}): {exc}")
            time.sleep(1.5)
    return None


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    out_path = repo_root / "data" / "gwrc-latest.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    existing = {}
    if out_path.exists():
        try:
            existing = json.loads(out_path.read_text(encoding="utf-8")).get("gauges", {})
        except Exception:
            existing = {}

    gauges_out = dict(existing)
    ok_count = 0
    for site, meas, method in GAUGES:
        key = f"{site}|{meas}"
        res = fetch_gauge(site, meas, method)
        if res:
            gauges_out[key] = res
            ok_count += 1
            vals = [v for _, v in res["series"]]
            print(f"  [OK] {site} ({meas}): {len(vals)}h | latest={vals[-1]:.2f} max={max(vals):.2f}")
        else:
            print(f"  [WARN] {site} ({meas}): kept previous snapshot if present")

    payload = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "Greater Wellington Regional Council Hilltop (hilltop.gw.govt.nz)",
        "gauges": gauges_out,
    }
    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"\nSaved {ok_count}/{len(GAUGES)} live GWRC gauges to {out_path} ({os.path.getsize(out_path):,} bytes)")


if __name__ == "__main__":
    main()
