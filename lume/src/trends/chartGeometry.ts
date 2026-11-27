export interface Pt { x: number; y: number }

const maxOf = (vals: number[]) => Math.max(1, ...vals);

/** Bars scaled to the max value; each bar gets an equal slot with a gap. */
export function barRects(values: number[], width: number, height: number, gap = 12): { x: number; y: number; w: number; h: number }[] {
  const max = maxOf(values), w = (width - gap * (values.length - 1)) / values.length;
  return values.map((v, i) => { const h = (v / max) * height; return { x: i * (w + gap), y: height - h, w, h }; });
}

/** Points for several series sharing one y scale; x evenly spaced edge to edge. */
export function linePoints(series: number[][], width: number, height: number): Pt[][] {
  const max = maxOf(series.flat());
  return series.map(vals => vals.map((v, i) => ({
    x: vals.length > 1 ? (i / (vals.length - 1)) * width : width / 2,
    y: height - (v / max) * height,
  })));
}

/** Smoothed (cubic Bezier, horizontal tangents) SVG path through the points. */
export function smoothPath(pts: Pt[]): string {
  if (!pts.length) return '';
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const mx = (pts[i - 1].x + pts[i].x) / 2;
    d += ` C${mx},${pts[i - 1].y} ${mx},${pts[i].y} ${pts[i].x},${pts[i].y}`;
  }
  return d;
}

export const yMax = (series: number[][]): number => maxOf(series.flat());
