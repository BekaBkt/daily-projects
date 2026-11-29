export interface ShadowConfig {
  /** Number of stacked shadows, 1 means a plain single shadow. */
  layers: number;
  /** Offset of the farthest layer, in px. */
  distance: number;
  /** Direction the shadow falls in degrees. 90 is straight down (CSS y grows downwards). */
  angle: number;
  /** Blur radius of the farthest layer, in px. */
  blur: number;
  /** Spread of the farthest layer, in px. Negative keeps long shadows tucked under the box. */
  spread: number;
  /** Combined opacity where every layer overlaps, 0–1. */
  opacity: number;
  /** Exponent for how offset and blur grow from layer to layer. 1 is linear, higher bunches layers near the box. */
  curve: number;
  /** 0–0.9. How much less the farthest layer contributes to the opacity than the nearest one. */
  falloff: number;
  /** Shadow color as #rrggbb. */
  color: string;
}

export interface Layer {
  x: number;
  y: number;
  blur: number;
  spread: number;
  alpha: number;
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * Per-layer alphas whose composite equals `opacity`.
 *
 * Stacked translucent layers composite as 1 - Π(1 - aᵢ), so plain opacity / n
 * comes out too light. Giving each layer aᵢ = 1 - (1 - opacity)^(wᵢ / Σw)
 * makes the product collapse back to (1 - opacity) for any weights.
 */
export function layerAlphas(count: number, opacity: number, falloff: number): number[] {
  const n = Math.max(1, Math.round(count));
  const target = Math.min(Math.max(opacity, 0), 0.999);
  const weights = Array.from({ length: n }, (_, i) => 1 - falloff * (n === 1 ? 0 : i / (n - 1)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  return weights.map((w) => 1 - Math.pow(1 - target, w / total));
}

export function compositeAlpha(alphas: readonly number[]): number {
  return 1 - alphas.reduce((rest, a) => rest * (1 - a), 1);
}

export function buildLayers(config: ShadowConfig): Layer[] {
  const n = Math.max(1, Math.round(config.layers));
  const alphas = layerAlphas(n, config.opacity, config.falloff);
  const rad = (config.angle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  return alphas.map((alpha, i) => {
    const t = (i + 1) / n;
    const eased = Math.pow(t, config.curve);
    const distance = config.distance * eased;
    return {
      x: distance * dirX,
      y: distance * dirY,
      blur: config.blur * eased,
      spread: config.spread * t,
      alpha,
    };
  });
}

/** The same final offset, blur and opacity as one shadow, for the side-by-side comparison. */
export function singleLayer(config: ShadowConfig): Layer {
  return buildLayers({ ...config, layers: 1, curve: 1 })[0];
}

function px(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? "0" : `${rounded}px`;
}

function alphaText(alpha: number): string {
  // Three decimals: far layers in a 10-layer stack can sit around 0.01.
  return String(Math.round(alpha * 1000) / 1000);
}

export function layerToCss(layer: Layer, rgb: Rgb): string {
  const parts = [px(layer.x), px(layer.y), px(layer.blur)];
  if (Math.round(layer.spread * 10) !== 0) parts.push(px(layer.spread));
  parts.push(`rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${alphaText(layer.alpha)})`);
  return parts.join(" ");
}

export function toBoxShadow(layers: readonly Layer[], rgb: Rgb): string {
  return layers.map((layer) => layerToCss(layer, rgb)).join(",\n    ");
}

export function toCssRule(layers: readonly Layer[], rgb: Rgb): string {
  return `box-shadow:\n    ${toBoxShadow(layers, rgb)};`;
}
