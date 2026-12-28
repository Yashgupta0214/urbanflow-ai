/**
 * Converts raw OpenStreetMap / SUMO technical IDs into plain, human-friendly labels
 * so anyone (not just traffic engineers) can immediately understand the UI.
 */

export function friendlyTlsName(tlsId: string): string {
  if (!tlsId) return "Traffic Signal";
  // Already short synthetic ID like A1, B1, C2
  if (tlsId.length <= 4) return `Signal ${tlsId}`;
  // Extract a clean 4-digit human tag from cluster/OSM numeric IDs
  const digits = tlsId.replace(/\D/g, "");
  const tag = digits.slice(-4) || tlsId.slice(0, 4).toUpperCase();
  return `Signal #${tag}`;
}

export function friendlyRoadName(name: string | undefined | null, edgeId: string): string {
  const n = (name || "").trim();
  if (n && !n.startsWith("Local Road")) return n;
  const digits = edgeId.replace(/\D/g, "");
  return `Side Street #${digits.slice(-4) || edgeId.slice(-4)}`;
}

export function friendlyDecisionText(reason: string): string {
  if (!reason) return "Adjusting signal timing";
  const r = reason.toLowerCase();
  if (r.includes("emergency") && r.includes("held")) {
    return "Holding green light so the ambulance can pass";
  }
  if (r.includes("emergency")) {
    return "Clearing intersection for approaching ambulance";
  }
  if (r.includes("max green")) {
    return "Switching lights to give waiting cross-traffic a turn";
  }
  if (r.includes("adaptive switch")) {
    return "Switched to green to clear a busier lane";
  }
  if (r.includes("extending")) {
    return "Keeping light green for cars still crossing";
  }
  return reason;
}

export function mpsToKmh(mps: number): string {
  return `${Math.round((mps || 0) * 3.6)} km/h`;
}

export function sortNamedRoadsFirst<T extends { edge_id: string; name: string }>(roads: T[]): T[] {
  return [...roads].sort((a, b) => {
    const aNamed = a.name && !a.name.startsWith("Local Road") ? 0 : 1;
    const bNamed = b.name && !b.name.startsWith("Local Road") ? 0 : 1;
    if (aNamed !== bNamed) return aNamed - bNamed;
    return (a.name || a.edge_id).localeCompare(b.name || b.edge_id);
  });
}
