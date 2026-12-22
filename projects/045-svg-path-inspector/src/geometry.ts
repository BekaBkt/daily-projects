import type { Point, Segment } from "./path";

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ArcCenter {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  phi: number;
  theta1: number;
  dtheta: number;
  /** True when the radii were too small to reach the end point and got scaled up. */
  scaled: boolean;
}

const vectorAngle = (ux: number, uy: number, vx: number, vy: number): number =>
  Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);

/**
 * Endpoint → center parameterization, SVG 2 implementation notes B.2.4–B.2.5.
 * Returns null when the arc is drawn as a straight line (a zero radius) or not at all (start = end).
 */
export function arcToCenter(seg: Segment): ArcCenter | null {
  if (seg.geom.type !== "arc") return null;
  const { start: p1, end: p2 } = seg;
  if (p1.x === p2.x && p1.y === p2.y) return null;
  let rx = Math.abs(seg.geom.rx);
  let ry = Math.abs(seg.geom.ry);
  if (rx === 0 || ry === 0) return null;

  const phi = ((seg.geom.rotation % 360) * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);

  const dx2 = (p1.x - p2.x) / 2;
  const dy2 = (p1.y - p2.y) / 2;
  const x1p = cos * dx2 + sin * dy2;
  const y1p = -sin * dx2 + cos * dy2;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  const scaled = lambda > 1;
  if (scaled) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p;
  const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
  const sign = seg.geom.largeArc !== seg.geom.sweep ? 1 : -1;
  const coef = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  const cx = cos * cxp - sin * cyp + (p1.x + p2.x) / 2;
  const cy = sin * cxp + cos * cyp + (p1.y + p2.y) / 2;

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = vectorAngle(1, 0, ux, uy);
  let dtheta = vectorAngle(ux, uy, vx, vy);
  if (!seg.geom.sweep && dtheta > 0) dtheta -= 2 * Math.PI;
  if (seg.geom.sweep && dtheta < 0) dtheta += 2 * Math.PI;

  return { cx, cy, rx, ry, phi, theta1, dtheta, scaled };
}

function arcPoint(a: ArcCenter, theta: number): Point {
  const cos = Math.cos(a.phi);
  const sin = Math.sin(a.phi);
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  return {
    x: a.cx + a.rx * cos * ct - a.ry * sin * st,
    y: a.cy + a.rx * sin * ct + a.ry * cos * st,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function pointAt(seg: Segment, t: number): Point {
  const { start: p0, end: p3, geom } = seg;
  switch (geom.type) {
    case "move":
      return p3;
    case "line":
    case "close":
      return { x: lerp(p0.x, p3.x, t), y: lerp(p0.y, p3.y, t) };
    case "quad": {
      const mt = 1 - t;
      return {
        x: mt * mt * p0.x + 2 * mt * t * geom.c.x + t * t * p3.x,
        y: mt * mt * p0.y + 2 * mt * t * geom.c.y + t * t * p3.y,
      };
    }
    case "cubic": {
      const mt = 1 - t;
      const a = mt * mt * mt;
      const b = 3 * mt * mt * t;
      const c = 3 * mt * t * t;
      const d = t * t * t;
      return {
        x: a * p0.x + b * geom.c1.x + c * geom.c2.x + d * p3.x,
        y: a * p0.y + b * geom.c1.y + c * geom.c2.y + d * p3.y,
      };
    }
    case "arc": {
      const center = arcToCenter(seg);
      if (!center) return { x: lerp(p0.x, p3.x, t), y: lerp(p0.y, p3.y, t) };
      return arcPoint(center, center.theta1 + center.dtheta * t);
    }
  }
}

/** Roots of a·t² + b·t + c in the open interval (0, 1). */
function unitRoots(a: number, b: number, c: number): number[] {
  const EPS = 1e-12;
  if (Math.abs(a) < EPS) {
    if (Math.abs(b) < EPS) return [];
    const t = -c / b;
    return t > 0 && t < 1 ? [t] : [];
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sq = Math.sqrt(disc);
  return [(-b + sq) / (2 * a), (-b - sq) / (2 * a)].filter((t) => t > 0 && t < 1);
}

/** Parameter values where the segment can reach its extreme x or y. */
function extremaParams(seg: Segment): number[] {
  const { start: p0, end: p3, geom } = seg;
  switch (geom.type) {
    case "quad": {
      // B'(t) = 0 → t = (p0 − c) / (p0 − 2c + p2), per axis.
      const ts: number[] = [];
      for (const k of ["x", "y"] as const) {
        const den = p0[k] - 2 * geom.c[k] + p3[k];
        if (den !== 0) {
          const t = (p0[k] - geom.c[k]) / den;
          if (t > 0 && t < 1) ts.push(t);
        }
      }
      return ts;
    }
    case "cubic": {
      const ts: number[] = [];
      for (const k of ["x", "y"] as const) {
        const [a0, a1, a2, a3] = [p0[k], geom.c1[k], geom.c2[k], p3[k]];
        // Derivative divided by 3: a·t² + b·t + c.
        ts.push(...unitRoots(-a0 + 3 * a1 - 3 * a2 + a3, 2 * (a0 - 2 * a1 + a2), a1 - a0));
      }
      return ts;
    }
    case "arc": {
      const center = arcToCenter(seg);
      if (!center) return [];
      const { rx, ry, phi, theta1, dtheta } = center;
      // dx/dθ = 0 and dy/dθ = 0 for a rotated ellipse; each repeats every π.
      const bases = [Math.atan2(-ry * Math.sin(phi), rx * Math.cos(phi)), Math.atan2(ry * Math.cos(phi), rx * Math.sin(phi))];
      const ts: number[] = [];
      for (const base of bases) {
        for (let k = -4; k <= 4; k++) {
          const t = (base + k * Math.PI - theta1) / dtheta;
          if (t > 0 && t < 1) ts.push(t);
        }
      }
      return ts;
    }
    default:
      return [];
  }
}

export function segmentBox(seg: Segment): Box {
  const points = [seg.start, seg.end, ...extremaParams(seg).map((t) => pointAt(seg, t))];
  if (seg.geom.type === "move") points.splice(0, 1);
  return boxOf(points);
}

function boxOf(points: Point[]): Box {
  return points.reduce<Box>(
    (b, p) => ({
      minX: Math.min(b.minX, p.x),
      minY: Math.min(b.minY, p.y),
      maxX: Math.max(b.maxX, p.x),
      maxY: Math.max(b.maxY, p.y),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
}

/** Tight bounding box of the whole path (exact, not sampled). Null for an empty path. */
export function pathBox(segments: Segment[]): Box | null {
  if (segments.length === 0) return null;
  return segments.map(segmentBox).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }));
}

/** Arc length. Exact for lines, polyline approximation for curves. */
export function segmentLength(seg: Segment, steps = 64): number {
  if (seg.geom.type === "move") return 0;
  if (seg.geom.type === "line" || seg.geom.type === "close") {
    return Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y);
  }
  let length = 0;
  let prev = seg.start;
  for (let i = 1; i <= steps; i++) {
    const p = pointAt(seg, i / steps);
    length += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return length;
}

/** A standalone `d` that draws only this segment, for highlighting. */
export function segmentPathData(seg: Segment): string {
  const { start: s, end: e, geom } = seg;
  const head = `M${s.x} ${s.y}`;
  switch (geom.type) {
    case "move":
      return `M${e.x} ${e.y}`;
    case "line":
    case "close":
      return `${head}L${e.x} ${e.y}`;
    case "quad":
      return `${head}Q${geom.c.x} ${geom.c.y} ${e.x} ${e.y}`;
    case "cubic":
      return `${head}C${geom.c1.x} ${geom.c1.y} ${geom.c2.x} ${geom.c2.y} ${e.x} ${e.y}`;
    case "arc":
      return `${head}A${geom.rx} ${geom.ry} ${geom.rotation} ${Number(geom.largeArc)} ${Number(geom.sweep)} ${e.x} ${e.y}`;
  }
}
