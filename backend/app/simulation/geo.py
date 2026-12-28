"""Exact coordinate projection from SUMO local metres (x, y) to MapLibre [lon, lat].

When city.net.xml carries a real OpenStreetMap UTM projection (via pyproj), uses
sumolib's exact convertXY2LonLat() so live vehicles align to 0.00m drift with
roads.geojson and intersections.geojson. Falls back to affine transform for
purely synthetic grids.
"""

from __future__ import annotations

import json
import logging
import math
from pathlib import Path

from app.config import settings

logger = logging.getLogger(__name__)


class GeoTransform:
    """Projects SUMO local metres (x, y) to WGS84 [lon, lat] with zero drift."""

    def __init__(
        self,
        transform_file: str | Path | None = None,
        net_file: str | Path | None = None,
    ) -> None:
        self._net = None
        self._use_sumolib = False

        # Prefer exact pyproj projection from city.net.xml when available
        npath = Path(net_file or settings.SUMO_NET_FILE)
        if npath.exists():
            try:
                import sumolib  # type: ignore

                net = sumolib.net.readNet(str(npath))
                # Probe once to verify geo-projection + pyproj are both present
                net.convertXY2LonLat(0.0, 0.0)
                self._net = net
                self._use_sumolib = True
                logger.info("GeoTransform: using exact pyproj projection from %s", npath.name)
            except Exception as exc:
                logger.info("GeoTransform: affine fallback (%s)", exc)

        path = Path(transform_file or settings.GEO_TRANSFORM_FILE)
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            self.origin_lon = float(data["origin_lon"])
            self.origin_lat = float(data["origin_lat"])
            self.meters_per_deg_lon = float(data["meters_per_deg_lon"])
            self.meters_per_deg_lat = float(data["meters_per_deg_lat"])
        else:
            self.origin_lon = 0.0
            self.origin_lat = 0.0
            self.meters_per_deg_lat = 111_320.0
            self.meters_per_deg_lon = 111_320.0 * math.cos(math.radians(self.origin_lat))

    def xy_to_lonlat(self, x: float, y: float) -> list[float]:
        if self._use_sumolib and self._net is not None:
            lon, lat = self._net.convertXY2LonLat(float(x), float(y))
            return [round(float(lon), 7), round(float(lat), 7)]
        lon = self.origin_lon + (x / self.meters_per_deg_lon)
        lat = self.origin_lat + (y / self.meters_per_deg_lat)
        return [round(lon, 7), round(lat, 7)]
