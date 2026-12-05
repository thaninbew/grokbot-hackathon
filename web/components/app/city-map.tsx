"use client"

import type { PickingInfo } from "@deck.gl/core"
import { ColumnLayer, ScatterplotLayer } from "@deck.gl/layers"
import { MapboxOverlay } from "@deck.gl/mapbox"
import type { Map as MapLibreMap } from "maplibre-gl"
import { useEffect, useMemo, useRef, useState } from "react"

import { useMap } from "@/components/ui/map"
import type { Attention, BridgeView } from "@/lib/contract"
import { ATTENTION } from "@/lib/ft"

type Rgb = [number, number, number]
type Tier = { token: string; px: number; radius: number; alpha: number }

const TIER: Record<Attention, Tier> = {
  POSSIBLE_CRITICAL: { token: "--critical", px: 110, radius: 7, alpha: 255 },
  WORSENED: { token: "--warning", px: 60, radius: 6, alpha: 240 },
  NOT_DONE: { token: "--warning", px: 60, radius: 6, alpha: 240 },
  NEW: { token: "--muted-foreground", px: 18, radius: 4.5, alpha: 150 },
  NONE: { token: "--success", px: 12, radius: 4.5, alpha: 150 },
}

const OVERVIEW = { pitch: 42, bearing: 0 }
const BUILDINGS = "city-buildings-3d"

function rgb(token: string): Rgb {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(token).trim().replace("#", "")
  const n = Number.parseInt(hex.slice(0, 6), 16)
  return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function attentionOf(v: BridgeView): Attention {
  return v.attention ?? "NONE"
}

export function fitAll(map: MapLibreMap, bridges: BridgeView[], duration: number) {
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
  map.easeTo({ center: cam.center, zoom: cam.zoom ?? 8, ...OVERVIEW, duration })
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

export function CityLayers({
  bridges,
  selected,
  onSelect,
}: {
  bridges: BridgeView[]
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
    const o = new MapboxOverlay({ interleaved: false, layers: [] })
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
    fitAll(map, bridges, 0)
  }, [map, isLoaded, bridges])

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
      return [...colors[t.token], isSel(v) ? 255 : t.alpha]
    }
    overlay.current.setProps({
      layers: [
        new ScatterplotLayer<BridgeView>({
          id: "bridge-halo",
          data: placed.filter(isSel),
          getPosition: (v) => [v.bridge.lon as number, v.bridge.lat as number],
          getRadius: 16,
          radiusUnits: "pixels",
          stroked: true,
          filled: true,
          getFillColor: [...colors["--foreground"], 28],
          getLineColor: [...colors["--foreground"], 220],
          lineWidthUnits: "pixels",
          getLineWidth: 2,
        }),
        ...[
          { id: "low", radius: 4.5, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius < 6) },
          { id: "watch", radius: 6, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius === 6) },
          { id: "critical", radius: 7, rows: placed.filter((v) => !isSel(v) && TIER[attentionOf(v)].radius > 6) },
          { id: "selected", radius: 10, rows: placed.filter(isSel) },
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
              onClick: (info: PickingInfo<BridgeView>) => {
                if (info.object) onSelect(info.object.bridge.structure_number)
              },
              updateTriggers: { getFillColor: [selected, colors], getElevation: selected },
            })
        ),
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
  }, [placed, selected, colors, zoom, onSelect])

  return <Buildings />
}
