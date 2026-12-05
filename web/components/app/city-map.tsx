"use client"

import type { PickingInfo } from "@deck.gl/core"
import { ColumnLayer, ScatterplotLayer } from "@deck.gl/layers"
import { MapboxOverlay } from "@deck.gl/mapbox"
import type { Map as MapLibreMap } from "maplibre-gl"
import { useEffect, useMemo, useRef, useState } from "react"

import { useMap } from "@/components/ui/map"
import type { Attention, BridgeView } from "@/lib/contract"
import { ATTENTION, type BridgeSpans } from "@/lib/ft"

type Rgb = [number, number, number]
type Tier = { token: string; px: number; radius: number; alpha: number }

const TIER: Record<Attention, Tier> = {
  POSSIBLE_CRITICAL: { token: "--critical", px: 110, radius: 9, alpha: 255 },
  WORSENED: { token: "--warning", px: 60, radius: 7.5, alpha: 240 },
  NOT_DONE: { token: "--warning", px: 60, radius: 7.5, alpha: 240 },
  NEW: { token: "--muted-foreground", px: 18, radius: 6, alpha: 150 },
  NONE: { token: "--success", px: 12, radius: 6, alpha: 150 },
}

export type ViewMode = "2d" | "3d"
export const PITCH: Record<ViewMode, number> = { "2d": 0, "3d": 42 }
const BUILDINGS = "city-buildings-3d"

function rgb(token: string): Rgb {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim().replace("#", "")
  const hex = raw.length === 3 ? [...raw].map((c) => c + c).join("") : raw
  const n = Number.parseInt(hex.slice(0, 6), 16)
  return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function attentionOf(v: BridgeView): Attention {
  return v.attention ?? "NONE"
}

export function fitAll(map: MapLibreMap, bridges: BridgeView[], duration: number, mode: ViewMode) {
  const pts = bridges.filter((v) => v.bridge.lon != null && v.bridge.lat != null)
  if (!pts.length) return
  const lons = pts.map((v) => v.bridge.lon as number)
  const lats = pts.map((v) => v.bridge.lat as number)
  const cam = map.cameraForBounds(
    [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    { padding: { top: 190, bottom: 70, left: 50, right: 80 } }
  )
  if (!cam) return
  map.easeTo({ center: cam.center, zoom: cam.zoom ?? 8, pitch: PITCH[mode], bearing: 0, duration })
}

function Buildings() {
  const { map, isLoaded, resolvedTheme } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || map.getLayer(BUILDINGS) || !map.getSource("protomaps")) return
    const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id
    map.addLayer(
      {
        id: BUILDINGS,
        type: "fill-extrusion",
        source: "protomaps",
        "source-layer": "buildings",
        minzoom: 13,
        paint: {
          "fill-extrusion-color": resolvedTheme === "dark" ? "#2a2a2e" : "#e7e7ea",
          "fill-extrusion-height": ["coalesce", ["get", "height"], ["get", "render_height"], 8],
          "fill-extrusion-base": ["coalesce", ["get", "min_height"], ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.85,
        },
      },
      firstSymbol
    )
  }, [map, isLoaded, resolvedTheme])
  return null
}

const SPAN = "city-bridge-span"

function BridgeSpan({ lines, token }: { lines: [number, number][][] | undefined; token: string | null }) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || !lines?.length || !token) return
    const color = getComputedStyle(document.documentElement).getPropertyValue(token).trim()
    map.addSource(SPAN, {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines } },
    })
    const layout = { "line-cap": "round", "line-join": "round" } as const
    map.addLayer({ id: `${SPAN}-glow`, type: "line", source: SPAN, layout, paint: { "line-color": color, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 10, 18, 36], "line-opacity": 0.35, "line-blur": 6 } })
    map.addLayer({ id: `${SPAN}-core`, type: "line", source: SPAN, layout, paint: { "line-color": color, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 18, 12] } })
    let frame = 0
    const pulse = (t: number) => {
      if (map.getLayer(`${SPAN}-glow`)) map.setPaintProperty(`${SPAN}-glow`, "line-opacity", 0.25 + 0.2 * (1 + Math.sin(t / 450)) / 2)
      frame = requestAnimationFrame(pulse)
    }
    if (token === "--critical") frame = requestAnimationFrame(pulse)
    return () => {
      cancelAnimationFrame(frame)
      if (map.getLayer(`${SPAN}-glow`)) map.removeLayer(`${SPAN}-glow`)
      if (map.getLayer(`${SPAN}-core`)) map.removeLayer(`${SPAN}-core`)
      if (map.getSource(SPAN)) map.removeSource(SPAN)
    }
  }, [map, isLoaded, lines, token])
  return null
}

export function CityLayers({
  bridges,
  selected,
  onSelect,
  mode,
  spans,
}: {
  bridges: BridgeView[]
  spans: BridgeSpans
  mode: ViewMode
  selected: string | null
  onSelect: (sn: string) => void
}) {
  const { map, isLoaded, resolvedTheme } = useMap()
  const overlay = useRef<MapboxOverlay | null>(null)
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? 8)
  const [colors, setColors] = useState<Record<string, Rgb> | null>(null)
  const fitted = useRef(false)

  useEffect(() => {
    if (!map) return
    const o = new MapboxOverlay({ interleaved: false, layers: [], pickingRadius: 10 })
    overlay.current = o
    map.addControl(o)
    const onZoom = () => setZoom(map.getZoom())
    map.on("zoom", onZoom)
    return () => {
      map.off("zoom", onZoom)
      map.removeControl(o)
      overlay.current = null
    }
  }, [map])

  useEffect(() => {
    if (!isLoaded) return
    const next: Record<string, Rgb> = { "--foreground": rgb("--foreground"), "--background": rgb("--background") }
    for (const t of Object.values(TIER)) next[t.token] = rgb(t.token)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read theme tokens from CSS after the theme class applies
    setColors(next)
  }, [isLoaded, resolvedTheme])

  useEffect(() => {
    if (!map || !isLoaded || fitted.current || !bridges.length) return
    fitted.current = true
    fitAll(map, bridges, 0, mode)
  }, [map, isLoaded, bridges, mode])

  const placed = useMemo(
    () =>
      bridges
        .filter((v) => v.bridge.lon != null && v.bridge.lat != null)
        .sort((a, z) => TIER[attentionOf(z)].px - TIER[attentionOf(a)].px),
    [bridges]
  )

  useEffect(() => {
    if (!overlay.current || !colors) return
    const metersPerPx = 57920 / 2 ** zoom
    const isSel = (v: BridgeView) => v.bridge.structure_number === selected
    const fill = (v: BridgeView): [number, number, number, number] => {
      const t = TIER[attentionOf(v)]
      return [...colors[t.token], isSel(v) ? (spans[v.bridge.structure_number] ? 70 : 255) : t.alpha]
    }
    const onClick = (info: PickingInfo<BridgeView>) => {
      if (info.object) onSelect(info.object.bridge.structure_number)
    }
    const markers =
      mode === "2d"
        ? [
            new ScatterplotLayer<BridgeView>({
              id: "bridge-dots",
              data: [...placed].reverse(),
              pickable: true,
              getPosition: (v) => [v.bridge.lon as number, v.bridge.lat as number],
              radiusUnits: "pixels",
              getRadius: (v) => TIER[attentionOf(v)].radius + (isSel(v) ? 3 : 1),
              stroked: true,
              getFillColor: fill,
              getLineColor: [...colors["--background"], 255],
              lineWidthUnits: "pixels",
              getLineWidth: 2,
              autoHighlight: true,
              highlightColor: [...colors["--foreground"], 60],
              onClick,
              updateTriggers: { getFillColor: [selected, colors], getRadius: selected },
            }),
          ]
        : null
    overlay.current.setProps({
      layers: [
        new ScatterplotLayer<BridgeView>({
          id: "bridge-halo",
          data: placed.filter(isSel),
          getPosition: (v) => [v.bridge.lon as number, v.bridge.lat as number],
          getRadius: 20,
          radiusUnits: "pixels",
          stroked: true,
          filled: true,
          getFillColor: [...colors["--foreground"], 0],
          getLineColor: [...colors["--foreground"], 220],
          lineWidthUnits: "pixels",
          getLineWidth: 2,
        }),
        ...(markers ?? [
          { id: "low", radius: 6, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius === 6) },
          { id: "watch", radius: 7.5, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius === 7.5) },
          { id: "critical", radius: 9, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius === 9) },
          { id: "selected", radius: 12, rows: placed.filter(isSel) },
        ].map(
          (g) =>
            new ColumnLayer<BridgeView>({
              id: `bridge-columns-${g.id}`,
              data: g.rows,
              diskResolution: 24,
              extruded: true,
              pickable: true,
              radiusUnits: "pixels",
              radius: g.radius,
              getPosition: (v) => [v.bridge.lon as number, v.bridge.lat as number],
              getElevation: (v) => TIER[attentionOf(v)].px * (isSel(v) ? 1.3 : 1),
              elevationScale: metersPerPx,
              getFillColor: fill,
              material: { ambient: 0.55, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 255] },
              autoHighlight: true,
              highlightColor: [...colors["--foreground"], 60],
              onClick,
              updateTriggers: { getFillColor: [selected, colors], getElevation: selected },
            })
        )),
      ],
      getCursor: ({ isHovering }) => (isHovering ? "pointer" : "grab"),
      getTooltip: ({ object }: PickingInfo<BridgeView>) =>
        object
          ? {
              text: `${object.bridge.bdept} · ${object.bridge.facility_carried}\n${ATTENTION[attentionOf(object)].label}`,
              className: "glass rounded-lg px-2 py-1 text-xs",
              style: { backgroundColor: "var(--glass)", color: "var(--foreground)", fontFamily: "inherit", fontSize: "12px" },
            }
          : null,
    })
  }, [placed, selected, colors, zoom, onSelect, mode, spans])

  const sel = placed.find((v) => v.bridge.structure_number === selected)
  return (
    <>
      <Buildings />
      <BridgeSpan
        lines={selected ? spans[selected]?.lines : undefined}
        token={sel ? TIER[attentionOf(sel)].token : null}
      />
    </>
  )
}
