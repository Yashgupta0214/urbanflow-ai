"""Helper utilities for locating Eclipse SUMO binaries and tools reliably."""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path


def get_sumo_home() -> Path | None:
    """Resolve SUMO_HOME from environment or pip-installed eclipse-sumo package."""
    env_home = os.environ.get("SUMO_HOME")
    if env_home:
        p = Path(env_home)
        if p.exists():
            return p

    try:
        import sumo  # type: ignore

        sumo_home = getattr(sumo, "SUMO_HOME", None)
        if sumo_home and Path(sumo_home).exists():
            return Path(sumo_home)
    except Exception:
        pass

    # Fallback: derive from binary on PATH
    sumo_bin = shutil.which("sumo")
    if sumo_bin:
        candidate = Path(sumo_bin).resolve().parent.parent
        if (candidate / "tools").exists():
            return candidate

    return None


def configure_sumo_env() -> Path | None:
    """Ensure SUMO_HOME and tools are configured in process environment."""
    sumo_home = get_sumo_home()
    if sumo_home is None:
        return None
    os.environ["SUMO_HOME"] = str(sumo_home)
    tools_dir = sumo_home / "tools"
    if tools_dir.exists() and str(tools_dir) not in sys.path:
        sys.path.append(str(tools_dir))
    return sumo_home


def find_binary(name: str) -> str:
    """Locate a SUMO binary such as 'sumo', 'netconvert', or 'netgenerate'."""
    sumo_home = configure_sumo_env()
    exe_name = f"{name}.exe" if os.name == "nt" and not name.endswith(".exe") else name

    if sumo_home is not None:
        candidate = sumo_home / "bin" / exe_name
        if candidate.exists():
            return str(candidate)
        candidate_no_ext = sumo_home / "bin" / name
        if candidate_no_ext.exists():
            return str(candidate_no_ext)

    found = shutil.which(name) or shutil.which(exe_name)
    if found:
        return found

    raise FileNotFoundError(
        f"SUMO binary '{name}' not found. Install eclipse-sumo or set SUMO_HOME."
    )
