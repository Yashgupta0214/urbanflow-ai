"""Inspects actual generated SUMO traffic light programs and controlled links.

Ensures the signal optimizer and emergency priority system NEVER invent arbitrary
signal strings or assume identical phase indices across intersections.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import xml.etree.ElementTree as ET

from app.config import settings


@dataclass
class PhaseInfo:
    index: int
    duration: float
    state: str
    is_green: bool
    is_yellow: bool
    is_all_red: bool
    green_incoming_edges: set[str] = field(default_factory=set)


@dataclass
class TlsProgramInfo:
    tls_id: str
    program_id: str
    phases: list[PhaseInfo]
    link_index_to_edge: dict[int, str]

    @property
    def green_phases(self) -> list[PhaseInfo]:
        return [p for p in self.phases if p.is_green]


class TlsRegistry:
    """Reads actual traffic light logic and connections from SUMO city.net.xml."""

    def __init__(self, net_file: str | Path | None = None) -> None:
        self.net_file = Path(net_file or settings.SUMO_NET_FILE)
        self.programs: dict[str, TlsProgramInfo] = {}
        self._load()

    def _load(self) -> None:
        if not self.net_file.exists():
            return

        tree = ET.parse(self.net_file)
        root = tree.getroot()

        # Map (tls_id, linkIndex) -> incoming edge ID from <connection> tags
        tls_links: dict[str, dict[int, str]] = {}
        for conn in root.findall("connection"):
            tl = conn.attrib.get("tl")
            link_idx = conn.attrib.get("linkIndex")
            from_edge = conn.attrib.get("from")
            if tl and link_idx is not None and from_edge and not from_edge.startswith(":"):
                tls_links.setdefault(tl, {})[int(link_idx)] = from_edge

        # Parse <tlLogic> programs
        for tl_elem in root.findall("tlLogic"):
            tls_id = tl_elem.attrib["id"]
            prog_id = tl_elem.attrib.get("programID", "0")
            link_map = tls_links.get(tls_id, {})

            phases: list[PhaseInfo] = []
            for idx, p_elem in enumerate(tl_elem.findall("phase")):
                dur = float(p_elem.attrib.get("duration", "10"))
                state = p_elem.attrib.get("state", "")
                has_green = ("G" in state) or ("g" in state)
                has_yellow = ("y" in state) or ("Y" in state)
                is_all_red = (not has_green) and (not has_yellow)

                green_edges: set[str] = set()
                if has_green:
                    for li, ch in enumerate(state):
                        if ch in ("G", "g") and li in link_map:
                            green_edges.add(link_map[li])

                phases.append(
                    PhaseInfo(
                        index=idx,
                        duration=dur,
                        state=state,
                        is_green=has_green and not has_yellow,
                        is_yellow=has_yellow,
                        is_all_red=is_all_red,
                        green_incoming_edges=green_edges,
                    )
                )

            self.programs[tls_id] = TlsProgramInfo(
                tls_id=tls_id,
                program_id=prog_id,
                phases=phases,
                link_index_to_edge=link_map,
            )

    def get(self, tls_id: str) -> TlsProgramInfo | None:
        return self.programs.get(tls_id)

    def find_phase_for_edge(self, tls_id: str, incoming_edge: str) -> int | None:
        """Find a valid green phase serving incoming_edge at tls_id, preferring major 'G' phases."""
        prog = self.programs.get(tls_id)
        if not prog:
            return None
        for phase in prog.green_phases:
            if incoming_edge in phase.green_incoming_edges:
                return phase.index
        return None

    def next_transition_phase(self, tls_id: str, current_phase: int) -> int:
        """Return the configured next phase index (typically yellow clearance)."""
        prog = self.programs.get(tls_id)
        if not prog or not prog.phases:
            return 0
        return (current_phase + 1) % len(prog.phases)

    def describe_phase(self, tls_id: str, phase_index: int) -> str:
        prog = self.programs.get(tls_id)
        if not prog or not (0 <= phase_index < len(prog.phases)):
            return "UNKNOWN"
        phase = prog.phases[phase_index]
        if phase.is_all_red:
            return "ALL-RED"
        if phase.is_yellow:
            return "YELLOW"
        if not phase.green_incoming_edges:
            return f"PHASE {phase_index}"
        # Determine dominant axis (EW vs NS) from edge IDs
        ew = 0
        ns = 0
        for eid in phase.green_incoming_edges:
            if "west" in eid or "east" in eid or (len(eid) == 4 and eid[1] == eid[3]):
                ew += 1
            else:
                ns += 1
        if ew > ns:
            return "EAST-WEST GREEN"
        if ns > ew:
            return "NORTH-SOUTH GREEN"
        return "MIXED GREEN"

    def to_summary_list(self) -> list[dict]:
        out = []
        for tls_id, prog in sorted(self.programs.items()):
            out.append(
                {
                    "tls_id": tls_id,
                    "program_id": prog.program_id,
                    "phase_count": len(prog.phases),
                    "phases": [
                        {
                            "index": p.index,
                            "duration": p.duration,
                            "state": p.state,
                            "type": "GREEN" if p.is_green else ("YELLOW" if p.is_yellow else "ALL_RED"),
                            "direction": self.describe_phase(tls_id, p.index),
                            "green_incoming_edges": sorted(p.green_incoming_edges),
                        }
                        for p in prog.phases
                    ],
                }
            )
        return out
