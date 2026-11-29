import type { ShadowConfig } from "./shadow";

export type NumericKey = Exclude<keyof ShadowConfig, "color">;

export interface RangeSpec {
  key: NumericKey;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

const pxText = (v: number) => `${v}px`;

function directionName(angle: number): string {
  const names = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
  return names[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}

export const RANGES: readonly RangeSpec[] = [
  { key: "layers", label: "Layers", min: 1, max: 10, step: 1, format: String },
  { key: "distance", label: "Distance", min: 0, max: 120, step: 1, format: pxText },
  { key: "angle", label: "Direction", min: 0, max: 359, step: 1, format: (v) => `${v}° (${directionName(v)})` },
  { key: "blur", label: "Blur", min: 0, max: 160, step: 1, format: pxText },
  { key: "spread", label: "Spread", min: -40, max: 20, step: 1, format: pxText },
  { key: "opacity", label: "Opacity", min: 0.05, max: 0.9, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  { key: "curve", label: "Curve", min: 1, max: 4, step: 0.1, format: (v) => v.toFixed(1) },
  { key: "falloff", label: "Alpha falloff", min: 0, max: 0.9, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
];

export const PRESETS: readonly { name: string; config: ShadowConfig }[] = [
  {
    name: "Subtle",
    config: { layers: 3, distance: 4, angle: 90, blur: 8, spread: 0, opacity: 0.12, curve: 1.6, falloff: 0.4, color: "#1f2340" },
  },
  {
    name: "Card",
    config: { layers: 5, distance: 16, angle: 90, blur: 28, spread: -4, opacity: 0.22, curve: 2, falloff: 0.5, color: "#1f2340" },
  },
  {
    name: "Floating",
    config: { layers: 7, distance: 48, angle: 90, blur: 72, spread: -12, opacity: 0.32, curve: 2.4, falloff: 0.65, color: "#1f2340" },
  },
  {
    name: "Sharp",
    config: { layers: 4, distance: 12, angle: 45, blur: 2, spread: 0, opacity: 0.4, curve: 1, falloff: 0, color: "#3b1f40" },
  },
];

export const DEFAULT_CONFIG: ShadowConfig = PRESETS[1].config;
export const DEFAULT_SURFACE = "#eef0f6";

const HEX = /^#[0-9a-f]{6}$/i;

export function clampToRange(spec: RangeSpec, value: number): number {
  const clamped = Math.min(Math.max(value, spec.min), spec.max);
  const snapped = spec.min + Math.round((clamped - spec.min) / spec.step) * spec.step;
  // Kill float noise like 0.30000000000000004 so the value round-trips through the URL cleanly.
  return Number(snapped.toFixed(4));
}

export interface AppState {
  config: ShadowConfig;
  surface: string;
}

/** Settings live in the hash so a shadow can be shared as a link. */
export function stateToHash({ config, surface }: AppState): string {
  const params = new URLSearchParams();
  for (const spec of RANGES) params.set(spec.key, String(config[spec.key]));
  params.set("color", config.color);
  params.set("surface", surface);
  return params.toString();
}

export function stateFromHash(hash: string): AppState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const config: ShadowConfig = { ...DEFAULT_CONFIG };
  for (const spec of RANGES) {
    const raw = params.get(spec.key);
    const value = raw === null || raw.trim() === "" ? NaN : Number(raw);
    if (Number.isFinite(value)) config[spec.key] = clampToRange(spec, value);
  }
  const color = params.get("color");
  if (color && HEX.test(color)) config.color = color.toLowerCase();
  const surface = params.get("surface");
  return { config, surface: surface && HEX.test(surface) ? surface.toLowerCase() : DEFAULT_SURFACE };
}
