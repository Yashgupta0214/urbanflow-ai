"""Generate an organic, non-grid synthetic city road network using SUMO netconvert.

Network features:
- 9 traffic-light-controlled intersections (A0..C2) arranged organically (no square grid!)
- Angled arterial boulevards, curved bypass segments, and a central hub (B1)
- 12 boundary entry/exit connectors positioned around the city perimeter
- 1 intentional bottleneck on edge B1B2 (1 lane, reduced speed) for scenario demonstrations
- Keeps all IDs (A0..C2, A1B1, B1C1, west_in_0..2, etc.) compatible with scenarios and tests
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import find_binary  # noqa: E402

NET_DIR = ROOT / "simulation" / "network"

# Organic intersection positions (in metres) — angled avenues & varied block sizes
NODE_COORDS: dict[str, tuple[float, float]] = {
    "A0": (-10.0, -40.0),
    "B0": (260.0, -10.0),
    "C0": (560.0, 35.0),
    "A1": (35.0, 255.0),
    "B1": (285.0, 235.0),
    "C1": (535.0, 285.0),
    "A2": (-25.0, 515.0),
    "B2": (235.0, 545.0),
    "C2": (505.0, 495.0),
}

BOUNDARY_COORDS: dict[str, tuple[float, float]] = {
    "W0": (-230.0, -110.0),
    "W1": (-205.0, 235.0),
    "W2": (-235.0, 590.0),
    "E0": (770.0, 95.0),
    "E1": (765.0, 270.0),
    "E2": (725.0, 560.0),
    "SA": (-45.0, -255.0),
    "SB": (290.0, -230.0),
    "SC": (605.0, -180.0),
    "NA": (-70.0, 735.0),
    "NB": (205.0, 765.0),
    "NC": (535.0, 710.0),
}


def build_nodes_xml() -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<nodes xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
        '       xsi:noNamespaceSchemaLocation="http://sumo.dlr.de/xsd/nodes_file.xsd">',
    ]
    for nid, (x, y) in NODE_COORDS.items():
        lines.append(
            f'    <node id="{nid}" x="{x:.1f}" y="{y:.1f}" type="traffic_light" tlType="static"/>'
        )
    for nid, (x, y) in BOUNDARY_COORDS.items():
        lines.append(
            f'    <node id="{nid}" x="{x:.1f}" y="{y:.1f}" type="priority"/>'
        )
    lines.append("</nodes>")
    return "\n".join(lines) + "\n"


def edge_params(from_id: str, to_id: str) -> tuple[int, float, int]:
    """Return (num_lanes, speed_m_s, priority) for a directed edge."""
    # Intentional bottleneck northbound on Midtown Ave upper segment
    if from_id == "B1" and to_id == "B2":
        return (1, 10.0, 2)

    # Major East-West arterial: row 1 (Central Blvd)
    if from_id.endswith("1") and to_id.endswith("1"):
        return (2, 13.89, 3)

    # Major North-South arterial: column B (Midtown Ave)
    if ("B" in from_id) and ("B" in to_id):
        return (2, 13.89, 3)

    # Secondary roads
    return (2, 11.11, 2)


COLS = ["A", "B", "C"]
ROWS = ["0", "1", "2"]


def _midpoint_curve(u: str, v: str, offset_x: float, offset_y: float) -> tuple[str, str]:
    all_nodes = {**NODE_COORDS, **BOUNDARY_COORDS}
    x0, y0 = all_nodes[u]
    x1, y1 = all_nodes[v]
    mx = (x0 + x1) / 2.0 + offset_x
    my = (y0 + y1) / 2.0 + offset_y
    fwd = f"{x0:.1f},{y0:.1f} {mx:.1f},{my:.1f} {x1:.1f},{y1:.1f}"
    rev = f"{x1:.1f},{y1:.1f} {mx:.1f},{my:.1f} {x0:.1f},{y0:.1f}"
    return fwd, rev


def build_edges_xml() -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<edges xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
        '       xsi:noNamespaceSchemaLocation="http://sumo.dlr.de/xsd/edges_file.xsd">',
    ]

    # Subtle natural road curves for select corridors so the network reads organically
    curves: dict[tuple[str, str], tuple[float, float]] = {
        ("A1", "B1"): (0.0, 22.0),
        ("B1", "C1"): (0.0, -24.0),
        ("A2", "B2"): (0.0, 28.0),
        ("B0", "C0"): (0.0, -26.0),
        ("A0", "A1"): (-28.0, 0.0),
        ("C1", "C2"): (26.0, 0.0),
        ("B0", "B1"): (22.0, 0.0),
        ("B1", "B2"): (-22.0, 0.0),
    }

    def add_bidir(u: str, v: str, fwd_id: str, rev_id: str) -> None:
        shape_attr_f = ""
        shape_attr_r = ""
        if (u, v) in curves:
            ox, oy = curves[(u, v)]
            sf, sr = _midpoint_curve(u, v, ox, oy)
            shape_attr_f = f' shape="{sf}"'
            shape_attr_r = f' shape="{sr}"'
        nl, sp, pr = edge_params(u, v)
        lines.append(
            f'    <edge id="{fwd_id}" from="{u}" to="{v}" numLanes="{nl}" speed="{sp:.2f}" priority="{pr}"{shape_attr_f}/>'
        )
        nl2, sp2, pr2 = edge_params(v, u)
        lines.append(
            f'    <edge id="{rev_id}" from="{v}" to="{u}" numLanes="{nl2}" speed="{sp2:.2f}" priority="{pr2}"{shape_attr_r}/>'
        )

    # Internal horizontal edges
    for ri, row in enumerate(ROWS):
        for ci in range(len(COLS) - 1):
            u = f"{COLS[ci]}{row}"
            v = f"{COLS[ci + 1]}{row}"
            add_bidir(u, v, f"{u}{v}", f"{v}{u}")

    # Internal vertical edges
    for ci, col in enumerate(COLS):
        for ri in range(len(ROWS) - 1):
            u = f"{col}{ROWS[ri]}"
            v = f"{col}{ROWS[ri + 1]}"
            add_bidir(u, v, f"{u}{v}", f"{v}{u}")

    # Boundary connectors with clean readable IDs
    for row in ROWS:
        add_bidir(f"W{row}", f"A{row}", f"west_in_{row}", f"west_out_{row}")
        add_bidir(f"C{row}", f"E{row}", f"east_out_{row}", f"east_in_{row}")

    for col in COLS:
        add_bidir(f"S{col}", f"{col}0", f"south_in_{col}", f"south_out_{col}")
        add_bidir(f"{col}2", f"N{col}", f"north_out_{col}", f"north_in_{col}")

    lines.append("</edges>")
    return "\n".join(lines) + "\n"


def generate() -> None:
    NET_DIR.mkdir(parents=True, exist_ok=True)
    nod_file = NET_DIR / "city.nod.xml"
    edg_file = NET_DIR / "city.edg.xml"
    net_file = NET_DIR / "city.net.xml"
    con_file = NET_DIR / "city.con.xml"
    tll_file = NET_DIR / "city.tll.xml"

    nod_file.write_text(build_nodes_xml(), encoding="utf-8")
    edg_file.write_text(build_edges_xml(), encoding="utf-8")

    netconvert = find_binary("netconvert")
    cmd = [
        netconvert,
        "--node-files",
        str(nod_file),
        "--edge-files",
        str(edg_file),
        "--output-file",
        str(net_file),
        "--plain-output-prefix",
        str(NET_DIR / "city"),
        "--tls.guess",
        "true",
        "--tls.default-type",
        "static",
        "--tls.green.time",
        "28",
        "--tls.yellow.time",
        "3",
        "--tls.allred.time",
        "1",
        "--no-turnarounds",
        "true",
        "--junctions.corner-detail",
        "5",
        "--default.lanewidth",
        "3.5",
        "--offset.disable-normalization",
        "true",
    ]
    print("Running netconvert:", " ".join(cmd))
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0:
        print("STDOUT:", res.stdout)
        print("STDERR:", res.stderr, file=sys.stderr)
        raise RuntimeError(f"netconvert failed with code {res.returncode}")

    print(f"Generated network files in {NET_DIR}:")
    for p in (nod_file, edg_file, con_file, tll_file, net_file):
        status = f"{p.stat().st_size:,} bytes" if p.exists() else "missing"
        print(f"  - {p.name}: {status}")


if __name__ == "__main__":
    generate()
