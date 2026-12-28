"""Download a real OpenStreetMap road network patch for UrbanFlow AI.

Default bounding box: Thakur Village / Kandivali East, Mumbai (approx 1km x 1km),
a real non-grid urban road network with major arterials, loops, and intersections.
"""

from __future__ import annotations

import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_OSM = ROOT / "simulation" / "network" / "real_map.osm"

# Thakur Village, Kandivali East, Mumbai: (south, west, north, east)
SOUTH, WEST, NORTH, EAST = 19.2025, 72.8665, 19.2115, 72.8765


def main() -> None:
    query = f"""[out:xml][timeout:25];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)$"]({SOUTH},{WEST},{NORTH},{EAST});
  >;
);
out body;
"""
    url = "https://overpass-api.de/api/interpreter?data=" + urllib.parse.quote(query)
    req = urllib.request.Request(url, headers={"User-Agent": "UrbanFlowAI-Hackathon/1.0"})
    print(f"Fetching real OpenStreetMap roads for Kandivali East, Mumbai ({SOUTH},{WEST},{NORTH},{EAST})...")
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    OUT_OSM.parent.mkdir(parents=True, exist_ok=True)
    OUT_OSM.write_bytes(data)
    print(f"Saved {len(data):,} bytes -> {OUT_OSM}")


if __name__ == "__main__":
    main()
