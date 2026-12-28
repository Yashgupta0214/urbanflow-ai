"use client";

import { useEffect, useRef } from "react";
import { api, WS_BASE } from "@/lib/api";
import { useSimStore } from "@/stores/useSimStore";

export function useSimSocket() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const setActiveSimId = useSimStore((s) => s.setActiveSimId);
  const setSnapshot = useSimStore((s) => s.setSnapshot);
  const setWsConnected = useSimStore((s) => s.setWsConnected);
  const lastSeqRef = useRef<number>(0);

  // Sync active simulation from backend health on mount
  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((h) => {
        if (cancelled) return;
        if (h?.active_simulation_id && !useSimStore.getState().activeSimId) {
          setActiveSimId(h.active_simulation_id);
        }
      })
      .catch(() => {
        // backend may still be starting
      });
    return () => {
      cancelled = true;
    };
  }, [setActiveSimId]);

  useEffect(() => {
    if (!activeSimId) {
      setWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByUser = false;
    lastSeqRef.current = 0;

    const connect = () => {
      if (closedByUser) return;
      const url = `${WS_BASE}/simulations/${activeSimId}/stream`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (typeof msg.sequence === "number") {
            if (lastSeqRef.current > 0 && msg.sequence > lastSeqRef.current + 5) {
              ws?.send(JSON.stringify({ type: "resync" }));
            }
            lastSeqRef.current = msg.sequence;
          }
          if (msg.type === "simulation_snapshot" && msg.data) {
            setSnapshot(msg.data);
          } else if (msg.type === "simulation_status" && msg.data) {
            const cur = useSimStore.getState().snapshot;
            if (cur && cur.simulation_id === activeSimId) {
              setSnapshot({ ...cur, status: msg.data.status });
            }
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
      setWsConnected(false);
    };
  }, [activeSimId, setSnapshot, setWsConnected]);
}
