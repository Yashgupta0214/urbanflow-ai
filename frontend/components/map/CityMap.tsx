"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useSimStore } from "@/stores/useSimStore";
import { useThemeStore } from "@/stores/useThemeStore";
import { api } from "@/lib/api";
import { friendlyRoadName } from "@/lib/labels";
import type { SimulationSnapshot } from "@/types";

// Free, zero-API-key dark & light vector basemaps from OpenFreeMap
const REAL_DARK_MAP_STYLE = "https://tiles.openfreemap.org/styles/dark";
const REAL_LIGHT_MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

function registerSprites(map: maplibregl.Map) {
  const addCanvas = (
    name: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void
  ) => {
    if (map.hasImage(name)) return;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    draw(ctx);
    map.addImage(
      name,
      { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data },
      { pixelRatio: 2 }
    );
  };

  // Compact crisp top-down vehicle icons
  addCanvas("veh-car", 24, 38, (ctx) => {
    ctx.fillStyle = "#38BDF8";
    ctx.strokeStyle = "#0B0F14";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(3, 2, 18, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.roundRect(6, 9, 12, 8, 2);
    ctx.roundRect(6, 24, 12, 5, 2);
    ctx.fill();
    ctx.fillStyle = "#FEF08A";
    ctx.fillRect(5, 2, 4, 3);
    ctx.fillRect(15, 2, 4, 3);
  });

  addCanvas("veh-bus", 26, 54, (ctx) => {
    ctx.fillStyle = "#F59E0B";
    ctx.strokeStyle = "#0B0F14";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(3, 2, 20, 50, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(6, 5, 14, 7);
    ctx.fillStyle = "#FEF3C7";
    ctx.fillRect(6, 17, 14, 26);
  });

  addCanvas("veh-truck", 26, 46, (ctx) => {
    ctx.fillStyle = "#E2E8F0";
    ctx.strokeStyle = "#0B0F14";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(3, 15, 20, 29, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#64748B";
    ctx.beginPath();
    ctx.roundRect(4, 2, 18, 14, 4);
    ctx.fill();
    ctx.stroke();
  });

  addCanvas("veh-motorcycle", 16, 28, (ctx) => {
    ctx.fillStyle = "#C084FC";
    ctx.strokeStyle = "#0B0F14";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(4, 2, 8, 24, 4);
    ctx.fill();
    ctx.stroke();
  });

  addCanvas("veh-ambulance", 34, 52, (ctx) => {
    ctx.fillStyle = "rgba(59,130,246,0.45)";
    ctx.beginPath();
    ctx.roundRect(0, 0, 34, 52, 9);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#2563EB";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(5, 5, 24, 42, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#EF4444";
    ctx.fillRect(15, 24, 4, 14);
    ctx.fillRect(10, 29, 14, 4);
    ctx.fillStyle = "#3B82F6";
    ctx.fillRect(9, 15, 7, 3.5);
    ctx.fillStyle = "#EF4444";
    ctx.fillRect(18, 15, 7, 3.5);
  });

  addCanvas("veh-fire_engine", 34, 56, (ctx) => {
    ctx.fillStyle = "rgba(239,68,68,0.45)";
    ctx.beginPath();
    ctx.roundRect(0, 0, 34, 56, 8);
    ctx.fill();
    ctx.fillStyle = "#DC2626";
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(5, 5, 24, 46, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(14, 16, 6, 30);
  });

  // Crisp 3-bulb vertical traffic signal sprites (unmistakable at any zoom!)
  const drawTrafficLight = (
    name: string,
    active: "green" | "yellow" | "red",
    priority = false
  ) => {
    addCanvas(name, 36, 56, (ctx) => {
      if (priority) {
        ctx.fillStyle = "rgba(59,130,246,0.45)";
        ctx.beginPath();
        ctx.arc(18, 28, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#60A5FA";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      // Signal housing
      ctx.fillStyle = "#0F172A";
      ctx.strokeStyle = priority ? "#60A5FA" : "#475569";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(7, 4, 22, 48, 6);
      ctx.fill();
      ctx.stroke();
      // Red bulb
      ctx.fillStyle = active === "red" ? "#EF4444" : "#3F1D22";
      ctx.beginPath();
      ctx.arc(18, 14, 5.5, 0, Math.PI * 2);
      ctx.fill();
      // Yellow bulb
      ctx.fillStyle = active === "yellow" ? "#F59E0B" : "#3D2E15";
      ctx.beginPath();
      ctx.arc(18, 28, 5.5, 0, Math.PI * 2);
      ctx.fill();
      // Green bulb
      ctx.fillStyle = active === "green" ? "#22C55E" : "#153224";
      ctx.beginPath();
      ctx.arc(18, 42, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });
  };
  drawTrafficLight("sig-green", "green", false);
  drawTrafficLight("sig-yellow", "yellow", false);
  drawTrafficLight("sig-red", "red", false);
  drawTrafficLight("sig-green-em", "green", true);
  drawTrafficLight("sig-yellow-em", "yellow", true);
  drawTrafficLight("sig-red-em", "red", true);

  // Start (S) and Finish (F) pin icons shown when hovering any vehicle
  const drawPin = (name: string, bg: string, letter: string) => {
    addCanvas(name, 36, 36, (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.arc(18, 18, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(18, 18, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, 18, 19);
    });
  };
  drawPin("pin-start", "#16A34A", "S");
  drawPin("pin-finish", "#DC2626", "F");

  addCanvas("icon-incident", 44, 44, (ctx) => {
    ctx.fillStyle = "rgba(239,68,68,0.38)";
    ctx.beginPath();
    ctx.arc(22, 22, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#DC2626";
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(22, 22, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(20, 12, 4, 12);
    ctx.beginPath();
    ctx.arc(22, 29, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function congestionColor(score: number): string {
  if (score >= 0.65) return "#EF4444";
  if (score >= 0.35) return "#F59E0B";
  return "#22C55E";
}

function buildDynamicRoadsFC(staticRoads: any, snapshot: SimulationSnapshot | null) {
  const byEdge = new Map((snapshot?.roads || []).map((r) => [r.edge_id, r]));
  return {
    type: "FeatureCollection",
    features: (staticRoads?.features || []).map((f: any) => {
      const live = byEdge.get(f.properties.edge_id);
      const score = live?.congestion_score ?? 0;
      const pred = live?.predicted_congestion ?? score;
      const hasIncident = Boolean(live?.has_incident);
      return {
        ...f,
        properties: {
          ...f.properties,
          congestion_score: score,
          predicted_congestion: pred,
          has_incident: hasIncident ? 1 : 0,
          show_alert: score >= 0.35 || hasIncident ? 1 : 0,
          color: hasIncident ? "#EF4444" : congestionColor(score),
          pred_color: congestionColor(pred),
        },
      };
    }),
  };
}

function buildVehiclesFC(snapshot: SimulationSnapshot | null) {
  const features = (snapshot?.vehicles ?? []).map((v) => {
    const known = ["car", "bus", "truck", "motorcycle", "ambulance", "fire_engine"].includes(v.type);
    return {

      type: "Feature",
      geometry: { type: "Point", coordinates: [v.lon, v.lat] },
      properties: {
        id: v.id,
        type: v.type,
        icon: known ? `veh-${v.type}` : "veh-car",
        speed: v.speed,
        angle: v.angle,
        edge_id: v.edge_id,
        is_emergency: v.type === "ambulance" || v.type === "fire_engine" ? 1 : 0,
      },
    }
  })

  return { type: "FeatureCollection", features };
}

function buildSignalsFC(staticInters: any, snapshot: SimulationSnapshot | null) {
  const byTls = new Map((snapshot?.signals || []).map((s) => [s.tls_id, s]));
  return {
    type: "FeatureCollection",
    features: (staticInters?.features || [])
      .filter((f: any) => f.properties.is_signalized)
      .map((f: any) => {
        const sig = byTls.get(f.properties.tls_id || f.properties.junction_id);
        const phaseType = sig?.phase_type ?? "GREEN";
        const phaseIdx = sig?.phase ?? 0;
        const em = Boolean(sig?.emergency_priority);
        // Real OSM traffic lights alternate Green(Phase 0) -> Yellow(1) -> Green(Phase 2, cross-street) -> Yellow(3)
        // Show GREEN when primary axis is active, YELLOW during transition, and RED when cross-street holds green!
        const icon =
          phaseType === "YELLOW"
            ? em ? "sig-yellow-em" : "sig-yellow"
            : phaseType === "ALL_RED" || phaseIdx >= 2
            ? em ? "sig-red-em" : "sig-red"
            : em ? "sig-green-em" : "sig-green";
        return {
          ...f,
          properties: {
            ...f.properties,
            icon,
            is_em: em ? 1 : 0,
            phase: phaseIdx,
          },
        };
      }),
  };
}

function buildIncidentsFC(staticRoads: any, snapshot: SimulationSnapshot | null) {
  const byEdge = new Map<string, any>(
    (staticRoads?.features || []).map((f: any) => [f.properties.edge_id, f])
  );
  const features = (snapshot?.incidents || [])
    .filter((inc) => inc.status === "ACTIVE")
    .map((inc) => {
      const roadFeat = byEdge.get(inc.edge_id);
      const coords = roadFeat?.geometry?.coordinates || [];
      if (coords.length < 2) return null;
      const mid = coords[Math.floor(coords.length / 2)];
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: mid },
        properties: { id: inc.id, edge_id: inc.edge_id },
      };
    })
    .filter(Boolean);
  return { type: "FeatureCollection", features };
}

function buildEmergencyRoutesFC(snapshot: SimulationSnapshot | null) {
  const features = (snapshot?.emergency_missions || [])
    .filter(
      (m) =>
        m.route_coords &&
        m.route_coords.length >= 2 &&
        !["COMPLETED", "CANCELLED", "FAILED"].includes(m.status)
    )
    .map((m) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: m.route_coords },
      properties: { id: m.id },
    }));
  return { type: "FeatureCollection", features };
}

export function CityMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const staticRoadsRef = useRef<any>(null);
  const staticIntersRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<{
    type: string;
    kmh: number;
    startName: string;
    endName: string;
    note: string;
  } | null>(null);

  const snapshot = useSimStore((s) => s.snapshot);
  const layers = useSimStore((s) => s.layers);
  const setSelected = useSimStore((s) => s.setSelected);
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: theme === "light" ? REAL_LIGHT_MAP_STYLE : REAL_DARK_MAP_STYLE,
      center: [72.8715, 19.207],
      zoom: 15.8,
      minZoom: 13.5,
      maxZoom: 19.5,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");

    map.on("load", async () => {
      try {
        registerSprites(map);

        const [roadsRes, intersRes] = await Promise.all([
          fetch("/data/roads.geojson"),
          fetch("/data/intersections.geojson"),
        ]);
        const roads = await roadsRes.json();
        const inters = await intersRes.json();
        if (cancelled) return;
        staticRoadsRef.current = roads;
        staticIntersRef.current = inters;

        // Zoom cleanly into the busy heart of Thakur Village so roads & vehicles are BIG and readable immediately!
        map.jumpTo({
          center: [72.8716, 19.2072],
          zoom: 16.8,
        });

        map.addSource("static-roads", { type: "geojson", data: roads });
        map.addSource("traffic-density-src", {
          type: "geojson",
          data: buildDynamicRoadsFC(roads, null) as any,
        });
        map.addSource("predicted-src", {
          type: "geojson",
          data: buildDynamicRoadsFC(roads, null) as any,
        });
        map.addSource("intersections-src", { type: "geojson", data: inters });
        map.addSource("signals-src", {
          type: "geojson",
          data: buildSignalsFC(inters, null) as any,
        });
        map.addSource("emergency-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addSource("vehicles-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addSource("incidents-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addSource("hovered-route-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addSource("hovered-ai-route-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addSource("hovered-pts-src", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });

        const isLight = theme === "light";

        // Lift dark basemap background slightly toward dark gray so it separates cleanly from obsidian black panels
        if (!isLight) {
          const styleLayers = map.getStyle()?.layers || [];
          for (const lyr of styleLayers) {
            if (lyr.type === "background") {
              map.setPaintProperty(lyr.id, "background-color", "#14171C");
            } else if (lyr.id === "landuse" || lyr.id.includes("landcover")) {
              try {
                map.setPaintProperty(lyr.id, "fill-color", "#181C22");
              } catch {
                // ignore if layer uses expression or non-fill type
              }
            } else if (lyr.id.includes("building") && lyr.type === "fill") {
              try {
                map.setPaintProperty(lyr.id, "fill-color", "#1D222A");
              } catch {
                // ignore if unsupported
              }
            }
          }
        }

        // Crisp roads tuned to the active basemap (Google/Apple Maps daylight vs night mode)
        map.addLayer({
          id: "road-casing",
          type: "line",
          source: "static-roads",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isLight
              ? ["case", ["get", "is_arterial"], "#64748B", "#94A3B8"]
              : "#475569",
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              14, ["case", ["get", "is_arterial"], 12, 6],
              16, ["case", ["get", "is_arterial"], 24, 15],
              18, ["case", ["get", "is_arterial"], 40, 26],
            ],
            "line-opacity": 1,
          },
        });
        map.addLayer({
          id: "road-network",
          type: "line",
          source: "static-roads",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isLight
              ? ["case", ["get", "is_arterial"], "#B8C2CE", "#CFD6E0"]
              : ["case", ["get", "is_arterial"], "#243447", "#1C2532"],
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              14, ["case", ["get", "is_arterial"], 9, 4],
              16, ["case", ["get", "is_arterial"], 19, 11.5],
              18, ["case", ["get", "is_arterial"], 33, 21],
            ],
            "line-opacity": 1,
          },
        });
        map.addLayer({
          id: "road-center-dash",
          type: "line",
          source: "static-roads",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-color": isLight
              ? ["case", ["get", "is_arterial"], "#FFFFFF", "#F8FAFC"]
              : ["case", ["get", "is_arterial"], "#60A5FA", "#475569"],
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              14, isLight ? 1.0 : 0.8,
              16, isLight ? 1.5 : 1.3,
              18, isLight ? 2.2 : 2.0,
            ],
            "line-dasharray": [4, 4],
            "line-opacity": isLight ? 0.9 : 0.55,
          },
        });

        // Live congestion highlight (only amber/red segments so real map stays clean!)
        map.addLayer({
          id: "traffic-density",
          type: "line",
          source: "traffic-density-src",
          filter: ["==", ["get", "show_alert"], 1],
          layout: { "line-cap": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": isLight ? 8 : 7,
            "line-opacity": isLight ? 0.9 : 0.72,
          },
        });

        // Predicted congestion overlay
        map.addLayer({
          id: "predicted-congestion",
          type: "line",
          source: "predicted-src",
          layout: { "line-cap": "round", visibility: "none" },
          paint: {
            "line-color": ["get", "pred_color"],
            "line-width": 3.5,
            "line-dasharray": [2, 2],
            "line-opacity": isLight ? 0.95 : 0.85,
          },
        });

        // Emergency route blue corridor
        map.addLayer({
          id: "emergency-routes-glow",
          type: "line",
          source: "emergency-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isLight ? "#2563EB" : "#3B82F6",
            "line-width": 16,
            "line-opacity": isLight ? 0.25 : 0.35,
          },
        });
        map.addLayer({
          id: "emergency-routes",
          type: "line",
          source: "emergency-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isLight ? "#1D4ED8" : "#60A5FA",
            "line-width": 4.5,
            "line-dasharray": [3, 1.5],
          },
        });

        // Unsignalized junctions
        map.addLayer({
          id: "intersections",
          type: "circle",
          source: "intersections-src",
          filter: ["!=", ["get", "is_signalized"], true],
          paint: {
            "circle-radius": 2.5,
            "circle-color": isLight ? "#64748B" : "#64748B",
            "circle-opacity": isLight ? 0.55 : 0.45,
          },
        });

        // Unmistakable 3-bulb vertical traffic signal icons synced live to SUMO
        map.addLayer({
          id: "traffic-signals",
          type: "symbol",
          source: "signals-src",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14, 0.58,
              16, 0.85,
              18, 1.25,
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Crisp, well-proportioned vehicles dead-center on the real Mumbai roads (no overlapping!)
        map.addLayer({
          id: "vehicles",
          type: "symbol",
          source: "vehicles-src",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14, 0.46,
              15.8, 0.68,
              16.8, 0.85,
              18, 1.12,
              19.5, 1.4,
            ],
            "icon-rotate": ["get", "angle"],
            "icon-rotation-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Hovered vehicle routes: Normal (dashed amber) + AI Optimized (solid glowing green)
        map.addLayer({
          id: "hovered-route-glow",
          type: "line",
          source: "hovered-route-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#F59E0B",
            "line-width": 10,
            "line-opacity": 0.25,
          },
        });
        map.addLayer({
          id: "hovered-route-line",
          type: "line",
          source: "hovered-route-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#F59E0B",
            "line-width": 4,
            "line-dasharray": [2.5, 2],
          },
        });
        map.addLayer({
          id: "hovered-ai-route-glow",
          type: "line",
          source: "hovered-ai-route-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#22C55E",
            "line-width": 13,
            "line-opacity": 0.32,
          },
        });
        map.addLayer({
          id: "hovered-ai-route-line",
          type: "line",
          source: "hovered-ai-route-src",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#4ADE80",
            "line-width": 4.5,
          },
        });
        map.addLayer({
          id: "hovered-points",
          type: "symbol",
          source: "hovered-pts-src",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 1.0,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Clear incident warning badge
        map.addLayer({
          id: "incidents",
          type: "symbol",
          source: "incidents-src",
          layout: {
            "icon-image": "icon-incident",
            "icon-size": 0.9,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Click handlers
        map.on("click", "traffic-density", (e) => {
          const eid = e.features?.[0]?.properties?.edge_id;
          if (eid) setSelected({ kind: "road", id: String(eid) });
        });
        map.on("click", "road-network", (e) => {
          const eid = e.features?.[0]?.properties?.edge_id;
          if (eid) setSelected({ kind: "road", id: String(eid) });
        });
        map.on("click", "traffic-signals", (e) => {
          const jid = e.features?.[0]?.properties?.junction_id;
          if (jid) setSelected({ kind: "intersection", id: String(jid) });
        });
        map.on("click", "incidents", (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) setSelected({ kind: "incident", id: String(id) });
        });
        map.on("click", "vehicles", (e) => {
          const props = e.features?.[0]?.properties;
          if (props?.is_emergency === 1) {
            const snap = useSimStore.getState().snapshot;
            const match = snap?.emergency_missions.find((m) => m.vehicle_id === props.id);
            if (match) setSelected({ kind: "emergency", id: match.id });
          } else if (props?.edge_id) {
            setSelected({ kind: "road", id: String(props.edge_id) });
          }
        });

        for (const lyr of ["road-network", "traffic-density", "traffic-signals", "incidents", "vehicles"]) {
          map.on("mouseenter", lyr, () => { map.getCanvas().style.cursor = "pointer"; });
          map.on("mouseleave", lyr, () => { map.getCanvas().style.cursor = ""; });
        }

        // Hover any vehicle to reveal BOTH Normal Route (amber dashed) and AI Optimized Route (green solid)!
        // Info card is pinned cleanly at the bottom-center so it NEVER blocks the map or route!
        let activeHoverVeh: string | null = null;

        map.on("mouseenter", "vehicles", (e) => {
          const vid = e.features?.[0]?.properties?.id;
          if (!vid) return;
          activeHoverVeh = String(vid);
          const snap = useSimStore.getState().snapshot;
          const veh = snap?.vehicles.find((v) => v.id === vid);
          if (!veh) return;

          const byEdge = new Map<string, any>(
            (staticRoadsRef.current?.features || []).map((f: any) => [f.properties.edge_id, f])
          );
          const edgeIds = veh.route?.length ? veh.route : [veh.edge_id];
          const coords: number[][] = [];
          for (const eid of edgeIds) {
            const rf = byEdge.get(eid);
            const rcoords = rf?.geometry?.coordinates || [];
            for (const pt of rcoords) {
              if (!coords.length || coords[coords.length - 1][0] !== pt[0] || coords[coords.length - 1][1] !== pt[1]) {
                coords.push(pt);
              }
            }
          }

          const routeSrc = map.getSource("hovered-route-src") as maplibregl.GeoJSONSource | undefined;
          const aiRouteSrc = map.getSource("hovered-ai-route-src") as maplibregl.GeoJSONSource | undefined;
          const ptsSrc = map.getSource("hovered-pts-src") as maplibregl.GeoJSONSource | undefined;

          if (coords.length >= 2) {
            routeSrc?.setData({
              type: "FeatureCollection",
              features: [{ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} }],
            } as any);
            ptsSrc?.setData({
              type: "FeatureCollection",
              features: [
                { type: "Feature", geometry: { type: "Point", coordinates: coords[0] }, properties: { icon: "pin-start" } },
                { type: "Feature", geometry: { type: "Point", coordinates: coords[coords.length - 1] }, properties: { icon: "pin-finish" } },
              ],
            } as any);
          }

          const originEdge = veh.origin_edge || edgeIds[0];
          const destEdge = veh.destination_edge || edgeIds[edgeIds.length - 1];
          const startName = friendlyRoadName(byEdge.get(originEdge)?.properties?.name, originEdge);
          const endName = friendlyRoadName(byEdge.get(destEdge)?.properties?.name, destEdge);
          const kmh = Math.round(veh.speed * 3.6);
          const simId = snap?.simulation_id;

          setHoveredInfo({
            type: veh.type.replace("_", " "),
            kmh,
            startName,
            endName,
            note: "Checking live AI route...",
          });

          if (simId && originEdge && destEdge && originEdge !== destEdge) {
            const isEm = veh.type === "ambulance" || veh.type === "fire_engine";
            api
              .previewRoute(simId, originEdge, destEdge, isEm)
              .then((res) => {
                if (activeHoverVeh !== String(vid)) return;
                if (res?.route_coords?.length >= 2) {
                  aiRouteSrc?.setData({
                    type: "FeatureCollection",
                    features: [
                      { type: "Feature", geometry: { type: "LineString", coordinates: res.route_coords }, properties: {} },
                    ],
                  } as any);
                }
                const note = res?.avoids_incident
                  ? "Detours around active incident!"
                  : !res?.same_as_shortest
                  ? "Better route avoids busy roads"
                  : "Current route is already optimal";
                setHoveredInfo({
                  type: veh.type.replace("_", " "),
                  kmh,
                  startName,
                  endName,
                  note,
                });
              })
              .catch(() => {
                if (activeHoverVeh === String(vid)) {
                  setHoveredInfo({
                    type: veh.type.replace("_", " "),
                    kmh,
                    startName,
                    endName,
                    note: "Same as normal route",
                  });
                }
              });
          } else {
            setHoveredInfo({
              type: veh.type.replace("_", " "),
              kmh,
              startName,
              endName,
              note: "Short single-road trip",
            });
          }
        });

        map.on("mouseleave", "vehicles", () => {
          activeHoverVeh = null;
          setHoveredInfo(null);
          for (const sid of ["hovered-route-src", "hovered-ai-route-src", "hovered-pts-src"]) {
            (map.getSource(sid) as maplibregl.GeoJSONSource | undefined)?.setData({
              type: "FeatureCollection",
              features: [],
            } as any);
          }
        });

        // Bright, legible HTML labels for every unique REAL OpenStreetMap street name (longest segment per street)
        const bestByName = new Map<string, { len: number; coord: [number, number] }>();
        for (const f of roads.features || []) {
          const name = String(f.properties?.name || "").trim();
          if (!name || name.startsWith("Local Road")) continue;
          const len = Number(f.properties?.length || 0);
          const coords = f.geometry?.coordinates || [];
          if (coords.length < 2) continue;
          const mid = coords[Math.floor(coords.length / 2)] as [number, number];
          const prev = bestByName.get(name);
          if (!prev || len > prev.len) {
            bestByName.set(name, { len, coord: mid });
          }
        }
        bestByName.forEach(({ coord }, name) => {
          const el = document.createElement("div");
          el.textContent = name;
          el.style.cssText = isLight
            ? "pointer-events:none;font-size:10px;font-weight:700;letter-spacing:0.03em;color:#0F172A;background:rgba(255,255,255,0.92);border:1px solid rgba(15,23,42,0.18);border-radius:4px;padding:1px 5px;white-space:nowrap;margin-bottom:18px;box-shadow:0 2px 6px rgba(15,23,42,0.12);z-index:1;"
            : "pointer-events:none;font-size:10px;font-weight:700;letter-spacing:0.03em;color:#F1F5F9;background:rgba(11,15,20,0.82);border:1px solid rgba(100,116,139,0.45);border-radius:4px;padding:1px 5px;white-space:nowrap;margin-bottom:18px;box-shadow:0 1px 4px rgba(0,0,0,0.5);z-index:1;";
          new maplibregl.Marker({ element: el, anchor: "bottom" })
            .setLngLat(coord)
            .addTo(map);
        });

        setMapReady(true);
      } catch (err) {
        console.error("Failed to initialize real Mumbai map:", err);
      }
    });

    return () => {
      cancelled = true;
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, [setSelected, theme]);

  const motion = useRef({
    id: "",
    time: -1,
    received: 0,
    points: new Map<string, { coordinates: number[]; properties: { angle: number } }>(),
  })

  useEffect(() => {
    if (!mapReady) return
    const source = mapRef.current?.getSource("vehicles-src") as maplibregl.GeoJSONSource | undefined
    if (!source) return

    const previous = motion.current
    const received = performance.now()
    const time = snapshot?.sim_time ?? -1
    const id = snapshot?.simulation_id ?? ""
    const continuous = previous.id === id && time > previous.time && previous.points.size > 0
    const duration = Math.min(4000, Math.max(100, received - previous.received))
    const data = buildVehiclesFC(snapshot)
    const points: typeof previous.points = new Map()
    const moves: Array<(progress: number) => void> = []
    for (const { geometry, properties } of data.features) {
      const coordinates = geometry.coordinates
      points.set(properties.id, { coordinates, properties })
      const start = previous.points.get(properties.id)
      if (!continuous || !start) continue
      const [x, y] = start.coordinates
      const [lon, lat] = coordinates
      const angle = start.properties.angle
      const turn = ((properties.angle - angle + 540) % 360) - 180
      if (x === lon && y === lat && turn === 0) continue
      moves.push((progress) => {
        coordinates[0] = x + (lon - x) * progress
        coordinates[1] = y + (lat - y) * progress
        properties.angle = angle + turn * progress
      })
    }
    motion.current = { id, time, received, points }

    let frame = 0
    let lastDraw = -Infinity
    const draw = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - received) / duration))
      // Avoid queuing GeoJSON work faster than MapLibre can process it.
      if (progress === 1 || (now - lastDraw >= 32 && source.loaded())) {
        for (const move of moves) move(progress)
        source.setData(data as any)
        lastDraw = now
      }
      if (progress < 1) frame = requestAnimationFrame(draw)
    }
    if (moves.length) draw(received)
    else source.setData(data as any)
    return () => cancelAnimationFrame(frame)
  }, [snapshot, mapReady])

  const lastRoadDrawRef = useRef<{ t: number; inc: number }>({ t: -1, inc: -1 });

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !staticRoadsRef.current || !staticIntersRef.current) return;

    (map.getSource("signals-src") as maplibregl.GeoJSONSource | undefined)?.setData(
      buildSignalsFC(staticIntersRef.current, snapshot) as any
    );
    (map.getSource("incidents-src") as maplibregl.GeoJSONSource | undefined)?.setData(
      buildIncidentsFC(staticRoadsRef.current, snapshot) as any
    );
    (map.getSource("emergency-src") as maplibregl.GeoJSONSource | undefined)?.setData(
      buildEmergencyRoutesFC(snapshot) as any
    );

    // Only rebuild the 461-edge congestion GeoJSON every ~2 sim seconds or when incidents change
    const simT = snapshot?.sim_time ?? 0;
    const incCount = snapshot?.incidents?.length ?? 0;
    if (
      lastRoadDrawRef.current.t < 0 ||
      Math.abs(simT - lastRoadDrawRef.current.t) >= 2 ||
      incCount !== lastRoadDrawRef.current.inc
    ) {
      lastRoadDrawRef.current = { t: simT, inc: incCount };
      const dynRoads = buildDynamicRoadsFC(staticRoadsRef.current, snapshot);
      (map.getSource("traffic-density-src") as maplibregl.GeoJSONSource | undefined)?.setData(dynRoads as any);
      (map.getSource("predicted-src") as maplibregl.GeoJSONSource | undefined)?.setData(dynRoads as any);
    }
  }, [snapshot, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const toggle = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };
    toggle("road-casing", layers["road-network"]);
    toggle("road-network", layers["road-network"]);
    toggle("road-center-dash", layers["road-network"]);
    toggle("traffic-density", layers["traffic-density"]);
    toggle("vehicles", layers.vehicles);
    toggle("traffic-signals", layers["traffic-signals"]);
    toggle("intersections", layers.intersections);
    toggle("incidents", layers.incidents);
    toggle("emergency-routes", layers["emergency-routes"]);
    toggle("emergency-routes-glow", layers["emergency-routes"]);
    toggle("predicted-congestion", layers["predicted-congestion"]);
  }, [layers, mapReady]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute left-1/2 top-3 hidden -translate-x-1/2 xl:block">
        <div className="maps-glass flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-1 text-[0.625rem] text-uf-muted">
          <span className="font-medium text-white">Mumbai · Thakur Village</span>
          <span className="h-2.5 w-px bg-white/15" />
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#30D158]" />Free</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#FFD60A]" />Slow</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#FF453A]" />Jam</span>
          <span className="flex items-center gap-1"><span className="h-2 w-1.5 rounded-sm bg-[#6EE7B7]" />Car</span>
          <span className="flex items-center gap-1"><span className="h-2 w-1.5 rounded-sm border border-[#34D399] bg-white" />EMS</span>
        </div>
      </div>

      {/* Fixed, non-blocking Vehicle Route Card (never covers the map route!) */}
      {hoveredInfo && (
        <div className="pointer-events-none maps-glass-strong absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-lg px-4 py-1.5 text-[0.6875rem] text-uf-text">
          <div className="flex flex-wrap items-center gap-2.5 whitespace-nowrap">
            <span className="font-semibold capitalize text-white">
              {hoveredInfo.type} · {hoveredInfo.kmh} km/h
            </span>
            <span className="h-3 w-px bg-white/15" />
            <span><span className="font-semibold text-[#30D158]">S</span> {hoveredInfo.startName}</span>
            <span className="text-uf-dim">→</span>
            <span><span className="font-semibold text-[#FF453A]">F</span> {hoveredInfo.endName}</span>
            <span className="h-3 w-px bg-white/15" />
            <span className="text-[#FFD60A]">┄ Normal</span>
            <span className="text-[#30D158]">━ AI ({hoveredInfo.note})</span>
          </div>
        </div>
      )}
    </div>
  );
}
