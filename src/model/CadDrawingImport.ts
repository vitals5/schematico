import DxfParser, {type IDxf, type IEntity} from 'dxf-parser';
import type {
  CadUnderlayData,
  CadUnderlayLayer,
  CadUnderlayPrimitive,
  DrawingPrimitive,
  FloorPlanData,
  Page,
  PageBox,
  PageText,
  WallSegment,
} from './types';
import {arcPoints} from './ImportedDrawing';

export const MAX_DRAWING_CAD_BYTES = 20 * 1024 * 1024;
const MAX_DRAWING_PRIMITIVES = 60000;

type Point = {x: number; y: number};
type Matrix = [number, number, number, number, number, number];
type Entity = IEntity & Record<string, any>;

const INSUNITS_MAP: Record<number, {label: string; mmPerUnit: number}> = {
  1: {label: 'in', mmPerUnit: 25.4},
  2: {label: 'ft', mmPerUnit: 304.8},
  4: {label: 'mm', mmPerUnit: 1},
  5: {label: 'cm', mmPerUnit: 10},
  6: {label: 'm', mmPerUnit: 1000},
  7: {label: 'km', mmPerUnit: 1e6},
  10: {label: 'yd', mmPerUnit: 914.4},
  13: {label: 'µm', mmPerUnit: 0.001},
  14: {label: 'dm', mmPerUnit: 100},
};

const ACI_HEX: Record<number, string> = {
  1: '#ef4444',
  2: '#eab308',
  3: '#22c55e',
  4: '#06b6d4',
  5: '#3b82f6',
  6: '#d946ef',
  7: '#cbd5e1',
  8: '#64748b',
  9: '#94a3b8',
  30: '#f97316',
  40: '#f59e0b',
  90: '#16a34a',
  150: '#38bdf8',
  210: '#a855f7',
};

export interface ParsedCadDrawing {
  sourceName: string;
  sourceFormat: 'dxf' | 'dwg';
  unit: string;
  mmPerUnit: number;
  unitDetected: boolean;
  boundsMm: {minX: number; minY: number; maxX: number; maxY: number; width: number; height: number};
  layers: CadUnderlayLayer[];
  graphics: CadUnderlayPrimitive[];
  diagnostics: string[];
}

export interface CadUnderlayBuildOptions {
  targetWidth: number;
  targetHeight: number;
  margin?: number;
  mmPerUnitOverride?: number;
  enabledLayers?: ReadonlySet<string>;
  opacity?: number;
  fitMode?: 'fit' | 'scale_ratio';
  scaleRatio?: number;
  drawingUnitsPerMm?: number;
}

function aciToHex(aci?: number, trueColor?: number): string {
  if (typeof trueColor === 'number' && Number.isFinite(trueColor) && trueColor > 0) {
    const hex = (trueColor & 0xffffff).toString(16).padStart(6, '0');
    return `#${hex}`;
  }
  if (typeof aci === 'number' && aci > 0) {
    if (ACI_HEX[aci]) return ACI_HEX[aci];
    const hue = ((aci * 37) % 360);
    return hslToHex(hue, 70, 62);
  }
  return '#cbd5e1';
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function linetypeToDash(lt?: string): number[] | undefined {
  if (!lt) return undefined;
  const u = lt.toUpperCase();
  if (u.includes('DASHDOT') || u.includes('CENTER')) return [6, 2, 1.5, 2];
  if (u.includes('DASH') || u.includes('HIDDEN')) return [4, 2];
  if (u.includes('DOT')) return [1, 2];
  return undefined;
}

/** Strips AutoCAD MTEXT formatting codes while keeping readable text and Unicode escapes. */
export function cleanDxfText(raw: string): string {
  return String(raw ?? '')
    .replace(/\\U\+([\dA-F]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\P/g, '\n')
    .replace(/\\~/g, ' ')
    .replace(/%%d/gi, '°')
    .replace(/%%p/gi, '±')
    .replace(/%%c/gi, '⌀')
    .replace(/\\S([^;^#]*)[/^#]([^;]*);/g, '$1/$2')
    .replace(/\\[ACFHQTWf][^;]*;/g, '')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const transform = (p: Point, m: Matrix): Point => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

function finitePt(p: any): Point | null {
  if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return null;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (Math.abs(p.x) > 1e9 || Math.abs(p.y) > 1e9) return null;
  return {x: p.x, y: p.y};
}

/** Evaluates a 2D B-Spline (DXF SPLINE) via Cox-de-Boor recursion into polyline points. */
function sampleSpline(controlPoints: Point[], degree: number, knots?: number[], segments = 32): Point[] {
  const n = controlPoints.length;
  if (n < 2) return controlPoints;
  const p = Math.max(1, Math.min(degree || 3, n - 1));
  let k = knots && knots.length >= n + p + 1 ? knots : [];
  if (!k.length) {
    // Open uniform knot vector
    k = [];
    const total = n + p + 1;
    for (let i = 0; i < total; i++) {
      if (i <= p) k.push(0);
      else if (i >= total - p - 1) k.push(1);
      else k.push((i - p) / (n - p));
    }
  }
  const tMin = k[p];
  const tMax = k[n];
  if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax <= tMin) {
    return controlPoints;
  }

  const basis = (i: number, deg: number, t: number): number => {
    if (deg === 0) {
      return (t >= k[i] && t < k[i + 1]) || (t === tMax && t >= k[i] && t <= k[i + 1]) ? 1 : 0;
    }
    const d1 = k[i + deg] - k[i];
    const d2 = k[i + deg + 1] - k[i + 1];
    let res = 0;
    if (d1 > 1e-12) res += ((t - k[i]) / d1) * basis(i, deg - 1, t);
    if (d2 > 1e-12) res += ((k[i + deg + 1] - t) / d2) * basis(i + 1, deg - 1, t);
    return res;
  };

  const out: Point[] = [];
  const count = Math.max(8, Math.min(96, segments));
  for (let s = 0; s <= count; s++) {
    const t = s === count ? tMax : tMin + ((tMax - tMin) * s) / count;
    let x = 0;
    let y = 0;
    let wSum = 0;
    for (let i = 0; i < n; i++) {
      const b = basis(i, p, t);
      if (b > 0) {
        x += b * controlPoints[i].x;
        y += b * controlPoints[i].y;
        wSum += b;
      }
    }
    if (wSum > 1e-9) out.push({x: x / wSum, y: y / wSum});
  }
  return out.length >= 2 ? out : controlPoints;
}

function computeGraphicsBounds(items: readonly CadUnderlayPrimitive[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const {drawing: g} of items) {
    if (g.kind === 'line') {
      add(g.x1, g.y1);
      add(g.x2, g.y2);
    } else if (g.kind === 'rect') {
      add(g.x, g.y);
      add(g.x + g.width, g.y + g.height);
    } else if (g.kind === 'circle') {
      add(g.x - g.radius, g.y - g.radius);
      add(g.x + g.radius, g.y + g.radius);
    } else if (g.kind === 'polygon') {
      for (const pt of g.points) add(pt.x, pt.y);
    } else if (g.kind === 'arc') {
      for (const pt of arcPoints(g)) add(pt.x, pt.y);
    } else if (g.kind === 'text') {
      add(g.x, g.y);
      add(g.x + g.text.length * g.size * 0.55, g.y - g.size);
    }
  }
  if (!Number.isFinite(minX)) {
    return {minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100};
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1e-3, maxX - minX),
    height: Math.max(1e-3, maxY - minY),
  };
}

/**
 * Parses a full ASCII DXF drawing into layered vector primitives in mm (Y-down),
 * preserving layers, colors, linetypes, blocks, dimensions, splines, and MTEXT.
 */
export function parseCadDrawingDxf(
  text: string,
  sourceName: string,
  sourceFormat: 'dxf' | 'dwg' = 'dxf',
  mmPerUnitOverride?: number
): ParsedCadDrawing {
  if (!text || text.length > MAX_DRAWING_CAD_BYTES || text.startsWith('AutoCAD Binary DXF')) {
    throw new Error('Ungültige oder zu große CAD-Datei (max. 20 MiB, ASCII-DXF benötigt).');
  }

  let data: IDxf | null = null;
  try {
    data = new DxfParser().parseSync(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('DXF-Datei konnte nicht gelesen werden.');
  }
  if (!data?.entities) {
    throw new Error('DXF-Datei enthält keine gültige ENTITIES-Sektion.');
  }

  const insUnitsCode = Number(data.header?.$INSUNITS ?? 0);
  const detected = INSUNITS_MAP[insUnitsCode];
  let mmPerUnit = mmPerUnitOverride ?? detected?.mmPerUnit ?? 1;
  let unit = mmPerUnitOverride ? `${mmPerUnitOverride} mm/Einh.` : detected?.label ?? 'mm';
  const unitDetected = Boolean(detected);

  const tableLayers = data.tables?.layer?.layers ?? {};
  const layerMeta = new Map<string, {color: string; visible: boolean; linetype?: string; count: number}>();
  for (const [name, info] of Object.entries(tableLayers)) {
    const rec = info as Record<string, any>;
    const visible = rec.visible !== false && !rec.frozen && (rec.colorIndex ?? 7) >= 0;
    layerMeta.set(name, {
      color: aciToHex(Math.abs(rec.colorIndex ?? 7), rec.color),
      visible,
      linetype: rec.lineType,
      count: 0,
    });
  }

  const graphics: CadUnderlayPrimitive[] = [];
  const skippedTypes = new Map<string, number>();
  const diagnostics: string[] = [];
  let truncated = false;

  const ensureLayerMeta = (name: string) => {
    const key = name || '0';
    let entry = layerMeta.get(key);
    if (!entry) {
      entry = {color: '#cbd5e1', visible: true, count: 0};
      layerMeta.set(key, entry);
    }
    return {key, entry};
  };

  const pushPrimitive = (layerName: string, drawing: DrawingPrimitive) => {
    if (graphics.length >= MAX_DRAWING_PRIMITIVES) {
      truncated = true;
      return;
    }
    const {key, entry} = ensureLayerMeta(layerName);
    entry.count++;
    graphics.push({layer: key, drawing});
  };

  const resolveStyle = (e: Entity, inheritedLayer: string, inheritedColor: string) => {
    const layerName = e.layer && e.layer !== '0' ? String(e.layer) : inheritedLayer || e.layer || '0';
    const {entry} = ensureLayerMeta(layerName);
    const ci = typeof e.colorIndex === 'number' ? e.colorIndex : undefined;
    let color = entry.color;
    if (ci === 0) color = inheritedColor; // ByBlock
    else if (ci && ci !== 256) color = aciToHex(Math.abs(ci), e.color);
    else if (typeof e.color === 'number' && e.color > 0 && ci !== 256) color = aciToHex(undefined, e.color);
    const dash = linetypeToDash(e.lineType || entry.linetype);
    return {layerName, color, dash};
  };

  const addCurve = (
    layerName: string,
    c: Point,
    a: Point,
    ratio: number,
    start: number,
    sweep: number,
    m: Matrix,
    color: string,
    dash?: number[]
  ) => {
    const u = transform(c, m);
    const xVec = {x: m[0] * a.x + m[2] * a.y, y: m[1] * a.x + m[3] * a.y};
    const yVec = {x: (-m[0] * a.y + m[2] * a.x) * ratio, y: (-m[1] * a.y + m[3] * a.x) * ratio};
    const rx = Math.hypot(xVec.x, xVec.y);
    const ry = Math.hypot(yVec.x, yVec.y);
    if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx < 1e-6 || ry < 1e-6) return;
    const at = (t: number) => ({
      x: u.x + xVec.x * Math.cos(t) + yVec.x * Math.sin(t),
      y: u.y + xVec.y * Math.cos(t) + yVec.y * Math.sin(t),
    });

    if (Math.abs(rx - ry) < 1e-5 && Math.abs(xVec.x * yVec.x + xVec.y * yVec.y) < 1e-5) {
      if (sweep >= 2 * Math.PI - 1e-6) {
        pushPrimitive(layerName, {kind: 'circle', x: u.x, y: u.y, radius: rx, color, width: 0.25});
      } else {
        const p0 = at(start);
        const angle = (Math.atan2(p0.y - u.y, p0.x - u.x) * 180) / Math.PI;
        const ccw = xVec.x * yVec.y - xVec.y * yVec.x < 0;
        pushPrimitive(layerName, {
          kind: 'arc',
          x: u.x,
          y: u.y,
          radius: rx,
          startAngle: angle,
          endAngle: angle + (ccw ? -1 : 1) * ((sweep * 180) / Math.PI),
          counterClockwise: ccw,
          color,
          width: 0.25,
          ...(dash ? {dash} : {}),
        });
      }
    } else {
      const steps = Math.max(8, Math.min(72, Math.ceil(sweep / (Math.PI / 24))));
      for (let i = 0; i < steps; i++) {
        const p1 = at(start + (sweep * i) / steps);
        const p2 = at(start + (sweep * (i + 1)) / steps);
        pushPrimitive(layerName, {
          kind: 'line',
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          color,
          width: 0.25,
          ...(dash ? {dash} : {}),
        });
      }
    }
  };

  let visited = 0;
  const visit = (
    entities: IEntity[],
    m: Matrix,
    stack: string[],
    inheritedLayer: string,
    inheritedColor: string
  ) => {
    for (const raw of entities) {
      if (truncated || ++visited > MAX_DRAWING_PRIMITIVES * 2) {
        truncated = true;
        return;
      }
      const e = raw as Entity;
      if (e.visible === false || e.type === 'VIEWPORT') continue;

      const {layerName, color, dash} = resolveStyle(e, inheritedLayer, inheritedColor);

      // Handle mirrored 2D OCS (extrusionDirection.z === -1) cleanly by flipping local X
      const zNormal = e.extrusionDirection?.z ?? e.extrusionDirectionZ;
      const entityMatrix: Matrix =
        zNormal !== undefined && zNormal < -0.5 ? multiply(m, [-1, 0, 0, 1, 0, 0]) : m;

      if (e.type === 'INSERT') {
        const block = data!.blocks?.[e.name];
        if (!block || stack.includes(e.name) || stack.length >= 16) continue;
        const p = finitePt(e.position) ?? {x: 0, y: 0};
        const base = finitePt(block.position) ?? {x: 0, y: 0};
        const a = ((e.rotation ?? 0) * Math.PI) / 180;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const sx = Number.isFinite(e.xScale) && e.xScale !== 0 ? e.xScale : 1;
        const sy = Number.isFinite(e.yScale) && e.yScale !== 0 ? e.yScale : 1;
        const rows = Math.max(1, Math.min(200, e.rowCount ?? 1));
        const cols = Math.max(1, Math.min(200, e.columnCount ?? 1));
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const dx = col * (e.columnSpacing ?? 0);
            const dy = row * (e.rowSpacing ?? 0);
            const local: Matrix = [
              c * sx,
              s * sx,
              -s * sy,
              c * sy,
              p.x + c * dx - s * dy - c * sx * base.x + s * sy * base.y,
              p.y + s * dx + c * dy - s * sx * base.x - c * sy * base.y,
            ];
            visit(block.entities ?? [], multiply(entityMatrix, local), [...stack, e.name], layerName, color);
          }
        }
        // Also emit INSERT's attached ATTRIB values if present
        if (Array.isArray(e.attribs)) {
          visit(e.attribs, entityMatrix, stack, layerName, color);
        }
      } else if (e.type === 'DIMENSION') {
        const dimBlock = e.block ? data!.blocks?.[e.block] : undefined;
        if (dimBlock?.entities?.length && !stack.includes(e.block) && stack.length < 16) {
          visit(dimBlock.entities, entityMatrix, [...stack, e.block], layerName, color);
        } else {
          skippedTypes.set('DIMENSION', (skippedTypes.get('DIMENSION') ?? 0) + 1);
        }
      } else if (e.type === 'LINE' || e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
        const verts = (e.vertices ?? []) as Array<Point & {bulge?: number}>;
        if (verts.length < 2) continue;
        const closed = Boolean(e.shape);
        const segCount = closed ? verts.length : verts.length - 1;
        for (let i = 0; i < segCount; i++) {
          const a = finitePt(verts[i]);
          const b = finitePt(verts[(i + 1) % verts.length]);
          if (!a || !b) continue;
          const bulge = verts[i].bulge ?? 0;
          if (Math.abs(bulge) > 1e-8) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy);
            if (len < 1e-6) continue;
            const factor = (1 - bulge * bulge) / (4 * bulge);
            const center = {x: (a.x + b.x) / 2 - dy * factor, y: (a.y + b.y) / 2 + dx * factor};
            const r = Math.hypot(a.x - center.x, a.y - center.y);
            const startAng = Math.atan2(a.y - center.y, a.x - center.x);
            const sweep = 4 * Math.atan(bulge);
            addCurve(
              layerName,
              center,
              {x: r, y: 0},
              1,
              sweep < 0 ? startAng + sweep : startAng,
              Math.abs(sweep),
              entityMatrix,
              color,
              dash
            );
          } else {
            const p1 = transform(a, entityMatrix);
            const p2 = transform(b, entityMatrix);
            pushPrimitive(layerName, {
              kind: 'line',
              x1: p1.x,
              y1: p1.y,
              x2: p2.x,
              y2: p2.y,
              color,
              width: 0.25,
              ...(dash ? {dash} : {}),
            });
          }
        }
      } else if (e.type === 'CIRCLE' || e.type === 'ARC') {
        const c = finitePt(e.center);
        const r = Number(e.radius);
        if (!c || !Number.isFinite(r) || r <= 0) continue;
        const sweep =
          e.type === 'CIRCLE'
            ? 2 * Math.PI
            : ((Number(e.endAngle) - Number(e.startAngle)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) ||
              2 * Math.PI;
        addCurve(layerName, c, {x: r, y: 0}, 1, e.type === 'CIRCLE' ? 0 : Number(e.startAngle) || 0, sweep, entityMatrix, color, dash);
      } else if (e.type === 'ELLIPSE') {
        const c = finitePt(e.center);
        const major = finitePt(e.majorAxisEndPoint);
        const ratio = Number(e.axisRatio);
        if (!c || !major || !Number.isFinite(ratio) || ratio <= 0) continue;
        const startA = Number(e.startAngle) || 0;
        const endA = Number(e.endAngle) || 2 * Math.PI;
        const sweep = ((endA - startA) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
        addCurve(layerName, c, major, ratio, startA, sweep, entityMatrix, color, dash);
      } else if (e.type === 'SPLINE') {
        const cps = ((e.controlPoints ?? e.fitPoints ?? []) as any[])
          .map(finitePt)
          .filter((p): p is Point => Boolean(p));
        if (cps.length < 2) continue;
        const sampled = sampleSpline(cps, Number(e.degreeOfSplineCurve) || 3, e.knotValues);
        for (let i = 0; i < sampled.length - 1; i++) {
          const p1 = transform(sampled[i], entityMatrix);
          const p2 = transform(sampled[i + 1], entityMatrix);
          pushPrimitive(layerName, {
            kind: 'line',
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            color,
            width: 0.25,
            ...(dash ? {dash} : {}),
          });
        }
      } else if (e.type === 'SOLID' || e.type === 'TRACE') {
        const pts = ((e.points ?? e.vertices ?? []) as any[])
          .map(finitePt)
          .filter((p): p is Point => Boolean(p))
          .map(p => transform(p, entityMatrix));
        if (pts.length >= 3) {
          pushPrimitive(layerName, {kind: 'polygon', points: pts, color, fill: color, width: 0.2});
        }
      } else if (e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTDEF' || e.type === 'ATTRIB') {
        if (e.invisible) continue;
        const cleaned = cleanDxfText(e.text ?? '');
        if (!cleaned) continue;
        const isMText = e.type === 'MTEXT';
        const height = Math.max(0.5, Number(e.textHeight ?? e.height ?? 2.5) || 2.5);
        const attach = isMText ? Number(e.attachmentPoint ?? 1) : 0;
        const h = Number(e.halign ?? e.horizontalJustification ?? 0);
        const anchor: 'start' | 'middle' | 'end' = isMText
          ? [2, 5, 8].includes(attach)
            ? 'middle'
            : [3, 6, 9].includes(attach)
              ? 'end'
              : 'start'
          : h === 2
            ? 'end'
            : h === 1 || h === 4
              ? 'middle'
              : 'start';
        const rawPos = isMText
          ? finitePt(e.position)
          : finitePt((h && e.endPoint) ? e.endPoint : e.startPoint ?? e.position);
        if (!rawPos) continue;
        const pos = transform(rawPos, entityMatrix);
        const rotRad = ((Number(e.rotation) || 0) * Math.PI) / 180;
        const dir = {
          x: entityMatrix[0] * Math.cos(rotRad) + entityMatrix[2] * Math.sin(rotRad),
          y: entityMatrix[1] * Math.cos(rotRad) + entityMatrix[3] * Math.sin(rotRad),
        };
        pushPrimitive(layerName, {
          kind: 'text',
          x: pos.x,
          y: pos.y,
          text: cleaned.slice(0, 500),
          size: Math.max(0.8, height * Math.hypot(entityMatrix[2], entityMatrix[3])),
          rotation: (Math.atan2(dir.y, dir.x) * 180) / Math.PI,
          anchor,
          color,
        });
      } else if (e.type !== 'POINT') {
        skippedTypes.set(e.type, (skippedTypes.get(e.type) ?? 0) + 1);
      }
    }
  };

  // Initial pass in raw DXF units (Y flipped to screen Y-down), then apply mmPerUnit
  const modelEntities = data.entities.filter(e => !e.inPaperSpace);
  const sourceEntities = modelEntities.length ? modelEntities : data.entities;
  visit(sourceEntities, [1, 0, 0, -1, 0, 0], [], '0', '#cbd5e1');

  if (!graphics.length) {
    throw new Error('Die DXF-Datei enthält keine darstellbaren 2D-Geometrieobjekte.');
  }

  // Unitless DXF smart heuristic (only when $INSUNITS was missing and no override supplied)
  const rawBounds = computeGraphicsBounds(graphics);
  if (!unitDetected && !mmPerUnitOverride) {
    const span = Math.max(rawBounds.width, rawBounds.height);
    if (span >= 3 && span <= 80) {
      mmPerUnit = 1000;
      unit = 'm (geschätzt)';
      diagnostics.push('Einheit ($INSUNITS) fehlte — anhand der Ausdehnung auf Meter (m) geschätzt.');
    } else if (span > 80 && span <= 2500) {
      mmPerUnit = 1;
      unit = 'mm (Standard)';
    } else {
      mmPerUnit = 1;
      unit = 'mm (geschätzt)';
    }
  }

  // Scale coordinates to mm
  const scaledGraphics: CadUnderlayPrimitive[] =
    mmPerUnit === 1
      ? graphics
      : graphics.map(({layer, drawing}) => ({
          layer,
          drawing: scaleDrawingPrimitive(drawing, mmPerUnit),
        }));

  const boundsMm = computeGraphicsBounds(scaledGraphics);

  if (truncated) {
    diagnostics.push(`Maximale Objektanzahl (${MAX_DRAWING_PRIMITIVES}) erreicht — weitere Elemente wurden gekürzt.`);
  }
  if (skippedTypes.size) {
    const summary = [...skippedTypes.entries()].map(([k, v]) => `${k} (${v})`).join(', ');
    diagnostics.push(`Nicht übernommene CAD-Objekttypen: ${summary}`);
  }

  const layers: CadUnderlayLayer[] = [...layerMeta.entries()]
    .filter(([, meta]) => meta.count > 0)
    .map(([name, meta]) => ({
      name,
      color: meta.color,
      visible: meta.visible,
      entityCount: meta.count,
    }))
    .sort((a, b) => b.entityCount - a.entityCount || a.name.localeCompare(b.name));

  return {
    sourceName,
    sourceFormat,
    unit,
    mmPerUnit,
    unitDetected,
    boundsMm,
    layers,
    graphics: scaledGraphics,
    diagnostics,
  };
}

function scaleDrawingPrimitive(g: DrawingPrimitive, f: number): DrawingPrimitive {
  if (g.kind === 'line') {
    return {...g, x1: g.x1 * f, y1: g.y1 * f, x2: g.x2 * f, y2: g.y2 * f};
  }
  if (g.kind === 'rect') {
    return {...g, x: g.x * f, y: g.y * f, width: g.width * f, height: g.height * f};
  }
  if (g.kind === 'circle') {
    return {...g, x: g.x * f, y: g.y * f, radius: g.radius * f};
  }
  if (g.kind === 'arc') {
    return {...g, x: g.x * f, y: g.y * f, radius: g.radius * f};
  }
  if (g.kind === 'polygon') {
    return {...g, points: g.points.map(pt => ({x: pt.x * f, y: pt.y * f}))};
  }
  return {...g, x: g.x * f, y: g.y * f, size: g.size * f};
}

function offsetDrawingPrimitive(g: DrawingPrimitive, dx: number, dy: number): DrawingPrimitive {
  if (g.kind === 'line') {
    return {...g, x1: g.x1 + dx, y1: g.y1 + dy, x2: g.x2 + dx, y2: g.y2 + dy};
  }
  if (g.kind === 'rect') {
    return {...g, x: g.x + dx, y: g.y + dy};
  }
  if (g.kind === 'circle' || g.kind === 'arc' || g.kind === 'text') {
    return {...g, x: g.x + dx, y: g.y + dy};
  }
  return {...g, points: g.points.map(pt => ({x: pt.x + dx, y: pt.y + dy}))};
}

/**
 * Builds a page-ready CadUnderlayData normalized to (0,0) and fitted into targetWidth × targetHeight.
 */
export function buildCadUnderlay(
  parsed: ParsedCadDrawing,
  options: CadUnderlayBuildOptions
): {underlay: CadUnderlayData; scale: number; offsetX: number; offsetY: number} {
  const unitFactor =
    options.mmPerUnitOverride && options.mmPerUnitOverride > 0
      ? options.mmPerUnitOverride / parsed.mmPerUnit
      : 1;

  const filtered = parsed.graphics
    .filter(item => !options.enabledLayers || options.enabledLayers.has(item.layer))
    .map(item => ({
      layer: item.layer,
      drawing: unitFactor === 1 ? item.drawing : scaleDrawingPrimitive(item.drawing, unitFactor),
    }));

  if (!filtered.length) {
    throw new Error('Mindestens ein sichtbarer Layer mit Geometrie muss ausgewählt sein.');
  }

  const bounds = computeGraphicsBounds(filtered);
  const normalized: CadUnderlayPrimitive[] = filtered.map(item => ({
    layer: item.layer,
    drawing: offsetDrawingPrimitive(item.drawing, -bounds.minX, -bounds.minY),
  }));

  const margin = options.margin ?? 45;
  const availW = Math.max(100, options.targetWidth - margin * 2);
  const availH = Math.max(100, options.targetHeight - margin * 2 - 40);

  let scale: number;
  if (options.fitMode === 'scale_ratio' && options.scaleRatio && options.scaleRatio > 0) {
    // Schematico A3 canvas is typically 1188 x 840 drawing units (~2.83 units/mm)
    const duPerMm = options.drawingUnitsPerMm ?? options.targetWidth / 420;
    scale = duPerMm / options.scaleRatio;
  } else {
    scale = Math.min(availW / bounds.width, availH / bounds.height);
  }

  const drawnW = bounds.width * scale;
  const drawnH = bounds.height * scale;
  const offsetX = Math.round((options.targetWidth - drawnW) / 2);
  const offsetY = Math.round((options.targetHeight - 36 - drawnH) / 2);

  const layers: CadUnderlayLayer[] = parsed.layers
    .filter(l => !options.enabledLayers || options.enabledLayers.has(l.name))
    .map(l => ({...l, visible: true}));

  const underlay: CadUnderlayData = {
    sourceName: parsed.sourceName,
    sourceFormat: parsed.sourceFormat,
    unit: parsed.unit,
    mmPerUnit: options.mmPerUnitOverride ?? parsed.mmPerUnit,
    scale,
    offsetX,
    offsetY,
    opacity: options.opacity ?? 0.8,
    visible: true,
    locked: true,
    layers,
    graphics: normalized,
    diagnostics: parsed.diagnostics,
  };

  return {underlay, scale, offsetX, offsetY};
}

/**
 * Extracts architectural WallSegments from selected CAD layers (parallel wall-line pairing + single wall segments)
 * and calibrates FloorPlanData.scale directly from CAD mm coordinates.
 */
export function extractFloorPlanFromCad(
  parsed: ParsedCadDrawing,
  options: CadUnderlayBuildOptions & {
    extractWalls?: boolean;
    wallLayers?: ReadonlySet<string>;
  }
): {floorPlan: FloorPlanData; underlay: CadUnderlayData} {
  const {underlay, scale, offsetX, offsetY} = buildCadUnderlay(parsed, options);
  // 1 meter = 1000 mm -> pixelPerMeter in Schematico drawing units
  const pixelPerMeter = Math.max(5, scale * 1000);
  const duPerMm = options.drawingUnitsPerMm ?? options.targetWidth / 420;
  const effectiveRatio = Math.max(10, Math.round((duPerMm * 1000) / pixelPerMeter));

  const walls: WallSegment[] = [];
  if (options.extractWalls !== false) {
    const autoWallLayers = new Set(
      underlay.layers
        .filter(l => /wall|wand|mauer|trag|arch|strukt|a-wall/i.test(l.name))
        .map(l => l.name)
    );
    const chosenWallLayers =
      options.wallLayers && options.wallLayers.size > 0
        ? options.wallLayers
        : autoWallLayers;

    const lineSegs: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      len: number;
      angle: number;
      used: boolean;
    }> = [];

    for (const item of underlay.graphics) {
      if (chosenWallLayers.size > 0 && !chosenWallLayers.has(item.layer)) continue;
      if (item.drawing.kind !== 'line') continue;
      const g = item.drawing;
      const len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
      if (len < 300) continue; // ignore segments shorter than 30 cm
      const angle = Math.atan2(g.y2 - g.y1, g.x2 - g.x1);
      lineSegs.push({
        x1: g.x1,
        y1: g.y1,
        x2: g.x2,
        y2: g.y2,
        len,
        angle: ((angle % Math.PI) + Math.PI) % Math.PI,
        used: false,
      });
    }

    // 1. Pair parallel opposite wall edges (60mm..550mm apart) into centered WallSegments
    for (let i = 0; i < lineSegs.length && walls.length < 400; i++) {
      const a = lineSegs[i];
      if (a.used) continue;
      const ux = (a.x2 - a.x1) / a.len;
      const uy = (a.y2 - a.y1) / a.len;
      const nx = -uy;
      const ny = ux;

      let bestIdx = -1;
      let bestDist = Infinity;
      for (let j = i + 1; j < lineSegs.length; j++) {
        const b = lineSegs[j];
        if (b.used) continue;
        const angleDiff = Math.min(
          Math.abs(a.angle - b.angle),
          Math.PI - Math.abs(a.angle - b.angle)
        );
        if (angleDiff > 0.06) continue; // > ~3.4 deg

        const d1 = (b.x1 - a.x1) * nx + (b.y1 - a.y1) * ny;
        const d2 = (b.x2 - a.x1) * nx + (b.y2 - a.y1) * ny;
        if (Math.abs(d1 - d2) > 40) continue;
        const perp = Math.abs((d1 + d2) / 2);
        if (perp < 60 || perp > 550) continue;

        const t1 = (b.x1 - a.x1) * ux + (b.y1 - a.y1) * uy;
        const t2 = (b.x2 - a.x1) * ux + (b.y2 - a.y1) * uy;
        const lo = Math.max(0, Math.min(t1, t2));
        const hi = Math.min(a.len, Math.max(t1, t2));
        if (hi - lo < Math.min(a.len, b.len) * 0.45) continue;

        if (perp < bestDist) {
          bestDist = perp;
          bestIdx = j;
        }
      }

      if (bestIdx >= 0) {
        const b = lineSegs[bestIdx];
        a.used = true;
        b.used = true;
        const signedPerp = ((b.x1 - a.x1) * nx + (b.y1 - a.y1) * ny) / 2;
        const t1 = (b.x1 - a.x1) * ux + (b.y1 - a.y1) * uy;
        const t2 = (b.x2 - a.x1) * ux + (b.y2 - a.y1) * uy;
        const lo = Math.min(0, t1, t2);
        const hi = Math.max(a.len, t1, t2);
        const sxMm = a.x1 + ux * lo + nx * signedPerp;
        const syMm = a.y1 + uy * lo + ny * signedPerp;
        const exMm = a.x1 + ux * hi + nx * signedPerp;
        const eyMm = a.y1 + uy * hi + ny * signedPerp;
        walls.push({
          id: `cad-wall-${walls.length + 1}`,
          start: {x: Math.round(offsetX + sxMm * scale), y: Math.round(offsetY + syMm * scale)},
          end: {x: Math.round(offsetX + exMm * scale), y: Math.round(offsetY + eyMm * scale)},
          thickness: Number((bestDist / 1000).toFixed(2)),
          isExterior: bestDist >= 240,
        });
      }
    }
  }

  const floorPlan: FloorPlanData = {
    scale: {
      scaleRatio: options.scaleRatio ?? effectiveRatio,
      pixelPerMeter,
    },
    walls,
    openings: [],
    rooms: [],
    circuits: [],
    arcWires: [],
    showRoomLabels: true,
    hideSymbolLabels: true,
  };

  return {floorPlan, underlay};
}

/**
 * Extracts editable PageText[] and PageBox[] elements from a CAD drawing, keeping remaining geometry as CadUnderlayData.
 */
export function extractEditableElementsFromCad(
  parsed: ParsedCadDrawing,
  options: CadUnderlayBuildOptions
): {texts: PageText[]; boxes: PageBox[]; underlay: CadUnderlayData} {
  const {underlay, scale, offsetX, offsetY} = buildCadUnderlay(parsed, options);
  const texts: PageText[] = [];
  const boxes: PageBox[] = [];
  const remaining: CadUnderlayPrimitive[] = [];

  for (const item of underlay.graphics) {
    if (item.drawing.kind === 'text' && texts.length < 500) {
      const g = item.drawing;
      texts.push({
        id: `cad-txt-${texts.length + 1}`,
        text: g.text,
        x: Math.round(offsetX + g.x * scale),
        y: Math.round(offsetY + g.y * scale),
        fontSize: Math.max(7, Math.min(48, Math.round(g.size * scale))),
        fontColor: g.color,
        align: g.anchor === 'middle' ? 'center' : g.anchor === 'end' ? 'right' : 'left',
        rotation: Math.round(g.rotation ?? 0),
      });
    } else if (item.drawing.kind === 'rect' && item.drawing.width * scale >= 30 && item.drawing.height * scale >= 20 && boxes.length < 100) {
      const g = item.drawing;
      boxes.push({
        id: `cad-box-${boxes.length + 1}`,
        x: Math.round(offsetX + g.x * scale),
        y: Math.round(offsetY + g.y * scale),
        width: Math.round(g.width * scale),
        height: Math.round(g.height * scale),
        color: g.color,
        lineStyle: g.dash?.length ? 'dashed' : 'solid',
      });
    } else {
      remaining.push(item);
    }
  }

  return {
    texts,
    boxes,
    underlay: {...underlay, graphics: remaining},
  };
}

export function createPageFromCadImport(
  parsed: ParsedCadDrawing,
  config: {
    mode: 'floorplan' | 'underlay' | 'editable';
    pageNumber: string;
    title: string;
    higherLevel: string;
    location: string;
    projectTitle: string;
    author: string;
    company: string;
    enabledLayers?: ReadonlySet<string>;
    mmPerUnitOverride?: number;
    extractWalls?: boolean;
    wallLayers?: ReadonlySet<string>;
    scaleRatio?: number;
    opacity?: number;
  }
): Page {
  const width = 1188;
  const height = 840;
  const buildOpts: CadUnderlayBuildOptions = {
    targetWidth: width,
    targetHeight: height,
    enabledLayers: config.enabledLayers,
    mmPerUnitOverride: config.mmPerUnitOverride,
    opacity: config.opacity ?? 0.8,
    scaleRatio: config.scaleRatio,
  };

  const basePage: Page = {
    id: crypto.randomUUID(),
    pageNumber: config.pageNumber || '1',
    pageType: config.mode === 'floorplan' ? 'installation' : 'schematic',
    title: config.title || parsed.sourceName.replace(/\.(dxf|dwg)$/i, ''),
    higherLevel: config.higherLevel || '',
    location: config.location || '',
    components: [],
    wires: [],
    texts: [],
    boxes: [],
    plotFrame: {
      type: 'DIN_A3_LANDSCAPE',
      width,
      height,
      columns: 10,
      rows: ['A', 'B', 'C', 'D', 'E', 'F'],
      titleBlock: {
        projectTitle: config.projectTitle,
        commission: '',
        company: config.company,
        author: config.author,
        date: new Date().toISOString().slice(0, 10),
        revision: 'A',
        sheetNumber: config.pageNumber || '1',
        totalSheets: '1',
      },
    },
  };

  if (config.mode === 'floorplan') {
    const {floorPlan, underlay} = extractFloorPlanFromCad(parsed, {
      ...buildOpts,
      extractWalls: config.extractWalls,
      wallLayers: config.wallLayers,
    });
    basePage.floorPlan = floorPlan;
    basePage.cadUnderlay = underlay;
  } else if (config.mode === 'editable') {
    const {texts, boxes, underlay} = extractEditableElementsFromCad(parsed, buildOpts);
    basePage.texts = texts;
    basePage.boxes = boxes;
    if (underlay.graphics.length) basePage.cadUnderlay = underlay;
  } else {
    const {underlay} = buildCadUnderlay(parsed, buildOpts);
    basePage.cadUnderlay = underlay;
  }

  return basePage;
}
