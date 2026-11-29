import {DOMParser} from '@xmldom/xmldom';
import {SVGPathData} from 'svg-pathdata';
import type {CadUnderlayData, DrawingPrimitive} from '../model/types';
import {arcPoints, drawingToSvg, uprightSymbolSvg} from '../model/ImportedDrawing';

type Matrix = [number, number, number, number, number, number];
type Style = Record<string, string>;

export interface VectorStyle {
  stroke?: string;
  fill?: string;
  lineWidth: number;
  dash?: number[];
}

export type VectorPrimitive =
  | {kind: 'line'; x1: number; y1: number; x2: number; y2: number; style: VectorStyle}
  | {kind: 'polyline'; points: {x: number; y: number}[]; closed: boolean; style: VectorStyle}
  | {kind: 'circle'; x: number; y: number; radius: number; style: VectorStyle}
  | {
      kind: 'arc';
      x: number;
      y: number;
      radius: number;
      startAngle: number;
      endAngle: number;
      counterClockwise?: boolean;
      style: VectorStyle;
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      rotation: number;
      anchor: 'start' | 'middle' | 'end';
      baseline?: 'alphabetic' | 'middle';
      color: string;
      bold?: boolean;
    };

const identity: Matrix = [1, 0, 0, 1, 0, 0];
const numbers = (s: string) =>
  (s.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) ?? []).map(Number);

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

const applyMatrix = (m: Matrix, x: number, y: number): {x: number; y: number} => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});

function parseTransform(value: string): Matrix {
  let matrix = identity;
  for (const [, name, args] of value.matchAll(/([a-z]+)\s*\(([^)]*)\)/gi)) {
    const n = numbers(args);
    let next = identity;
    switch (name.toLowerCase()) {
      case 'matrix':
        if (n.length === 6) next = n as Matrix;
        break;
      case 'translate':
        next = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
        break;
      case 'scale':
        next = [n[0], 0, 0, n[1] ?? n[0], 0, 0];
        break;
      case 'rotate': {
        const angle = (n[0] * Math.PI) / 180;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const x = n[1] ?? 0;
        const y = n[2] ?? 0;
        next = [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
        break;
      }
      case 'skewx':
        next = [1, 0, Math.tan((n[0] * Math.PI) / 180), 1, 0, 0];
        break;
      case 'skewy':
        next = [1, Math.tan((n[0] * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    matrix = multiply(matrix, next);
  }
  return matrix;
}

const PRESENTATION = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'visibility',
  'display',
];

function styleFor(el: Element, inherited: Style): Style {
  const style = {...inherited};
  for (const key of PRESENTATION) {
    if (el.hasAttribute(key)) style[key] = el.getAttribute(key)!;
  }
  for (const decl of (el.getAttribute('style') ?? '').split(';')) {
    const colon = decl.indexOf(':');
    if (colon >= 0) style[decl.slice(0, colon).trim()] = decl.slice(colon + 1).trim();
  }
  return style;
}

const childElements = (el: Element): Element[] =>
  Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);

function resolveColor(value: string | undefined, foreground: string, monochrome: boolean): string | undefined {
  if (!value || value === 'none' || value === 'transparent') return undefined;
  const resolved = value === 'currentColor' ? foreground : value;
  if (monochrome) return '#000000';
  if (/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(resolved)) return resolved;
  if (resolved === 'white') return '#ffffff';
  return '#000000';
}

function sampleCubicBezier(
  p0: {x: number; y: number},
  p1: {x: number; y: number},
  p2: {x: number; y: number},
  p3: {x: number; y: number},
  steps = 10
): {x: number; y: number}[] {
  const pts: {x: number; y: number}[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return pts;
}

/**
 * Extracts target-independent vector primitives from a Schematico library SVG symbol.
 * Uses the same SVG transform/path/text normalization as SymbolSvg.ts so DXF and PDF stay identical.
 */
export function svgToVectorPrimitives(
  svg: string,
  options: {
    x: number;
    y: number;
    width: number;
    height: number;
    symbolWidth: number;
    symbolHeight: number;
    rotation?: number;
    foreground?: string;
    monochrome?: boolean;
  }
): VectorPrimitive[] {
  const {
    x,
    y,
    width,
    height,
    symbolWidth,
    symbolHeight,
    rotation = 0,
    foreground = '#000000',
    monochrome = false,
  } = options;

  const sx = width / symbolWidth;
  const sy = height / symbolHeight;
  const cx = symbolWidth / 2;
  const cy = symbolHeight / 2;
  const rad = (rotation * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const base: Matrix = [
    sx * c,
    sy * s,
    -sx * s,
    sy * c,
    x + sx * (cx - c * cx + s * cy),
    y + sy * (cy - s * cx - c * cy),
  ];

  const out: VectorPrimitive[] = [];
  const root = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg">${uprightSymbolSvg(svg, rotation)}</svg>`,
    'image/svg+xml'
  ).documentElement;
  if (!root) return out;

  const emitPath = (d: string, matrix: Matrix, style: VectorStyle) => {
    let commands;
    try {
      commands = new SVGPathData(d)
        .toAbs()
        .normalizeHVZ(false)
        .normalizeST()
        .qtToC()
        .aToC()
        .matrix(...matrix).commands;
    } catch {
      return;
    }

    let current: {x: number; y: number}[] = [];
    let cursor = {x: 0, y: 0};
    let start = {x: 0, y: 0};

    const flush = (closed: boolean) => {
      if (current.length >= 2) {
        if (!closed && current.length === 2) {
          out.push({
            kind: 'line',
            x1: current[0].x,
            y1: current[0].y,
            x2: current[1].x,
            y2: current[1].y,
            style,
          });
        } else {
          out.push({kind: 'polyline', points: current, closed, style});
        }
      }
      current = [];
    };

    for (const cmd of commands) {
      if (cmd.type === SVGPathData.MOVE_TO) {
        flush(false);
        cursor = {x: cmd.x, y: cmd.y};
        start = cursor;
        current = [cursor];
      } else if (cmd.type === SVGPathData.LINE_TO) {
        cursor = {x: cmd.x, y: cmd.y};
        current.push(cursor);
      } else if (cmd.type === SVGPathData.CURVE_TO) {
        const sampled = sampleCubicBezier(
          cursor,
          {x: cmd.x1, y: cmd.y1},
          {x: cmd.x2, y: cmd.y2},
          {x: cmd.x, y: cmd.y},
          8
        );
        current.push(...sampled);
        cursor = {x: cmd.x, y: cmd.y};
      } else if (cmd.type === SVGPathData.CLOSE_PATH) {
        flush(true);
        cursor = start;
      }
    }
    flush(false);
  };

  const visit = (el: Element, parent: Matrix, inherited: Style) => {
    const tag = el.localName || el.tagName;
    const style = styleFor(el, inherited);
    if (
      ['defs', 'title', 'desc', 'metadata', 'script', 'style'].includes(tag) ||
      style.display === 'none' ||
      style.visibility === 'hidden'
    ) {
      return;
    }

    const matrix = multiply(parent, parseTransform(el.getAttribute('transform') ?? ''));
    if (['svg', 'g', 'a'].includes(tag)) {
      for (const child of childElements(el)) visit(child, matrix, style);
      return;
    }

    const num = (attr: string, fallback = 0) => {
      const v = Number.parseFloat(el.getAttribute(attr) ?? '');
      return Number.isFinite(v) ? v : fallback;
    };

    const stroke = resolveColor(style.stroke, foreground, monochrome);
    const fill = resolveColor(style.fill, foreground, monochrome);
    if (!stroke && !fill) return;

    const scale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])) || 1;
    const dashRaw =
      style['stroke-dasharray'] && style['stroke-dasharray'] !== 'none'
        ? numbers(style['stroke-dasharray']).map(v => v * scale)
        : undefined;
    const vecStyle: VectorStyle = {
      stroke,
      fill,
      lineWidth: (Number.parseFloat(style['stroke-width']) || 1) * scale,
      ...(dashRaw?.length ? {dash: dashRaw} : {}),
    };

    if (tag === 'text') {
      if (!fill) return;
      const fontSize = (Number.parseFloat(style['font-size']) || 8) * Math.hypot(matrix[2], matrix[3]);
      const angleDeg = (Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI;
      const anchor =
        style['text-anchor'] === 'middle'
          ? 'middle'
          : style['text-anchor'] === 'end'
            ? 'end'
            : 'start';
      const baseline = /^(middle|central)$/.test(style['dominant-baseline'] ?? '')
        ? 'middle'
        : 'alphabetic';
      const bold = style['font-weight'] === 'bold' || Number(style['font-weight']) >= 600;
      const spans = childElements(el).filter(c => (c.localName || c.tagName) === 'tspan');
      if (!spans.length) {
        const text = (el.textContent ?? '').trim();
        if (text) {
          const p = applyMatrix(matrix, num('x'), num('y'));
          out.push({
            kind: 'text',
            x: p.x,
            y: p.y,
            text,
            size: fontSize,
            rotation: angleDeg,
            anchor,
            baseline,
            color: fill,
            bold,
          });
        }
      } else {
        let py = num('y');
        for (const span of spans) {
          py = span.hasAttribute('y') ? Number.parseFloat(span.getAttribute('y')!) : py;
          py += Number.parseFloat(span.getAttribute('dy') ?? '0') || 0;
          const px = span.hasAttribute('x') ? Number.parseFloat(span.getAttribute('x')!) : num('x');
          const text = (span.textContent ?? '').trim();
          if (text) {
            const p = applyMatrix(matrix, px, py);
            out.push({
              kind: 'text',
              x: p.x,
              y: p.y,
              text,
              size: fontSize,
              rotation: angleDeg,
              anchor,
              baseline,
              color: fill,
              bold,
            });
          }
        }
      }
      return;
    }

    if (tag === 'line') {
      if (!stroke) return;
      const a = applyMatrix(matrix, num('x1'), num('y1'));
      const b = applyMatrix(matrix, num('x2'), num('y2'));
      out.push({kind: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, style: vecStyle});
      return;
    }

    if (tag === 'circle') {
      const r = num('r');
      const ux = Math.hypot(matrix[0], matrix[1]);
      const uy = Math.hypot(matrix[2], matrix[3]);
      if (r > 0 && Math.abs(ux - uy) < 1e-4 && Math.abs(matrix[0] * matrix[2] + matrix[1] * matrix[3]) < 1e-4) {
        const center = applyMatrix(matrix, num('cx'), num('cy'));
        out.push({kind: 'circle', x: center.x, y: center.y, radius: r * ux, style: vecStyle});
        return;
      }
    }

    let d = '';
    if (tag === 'path') {
      d = el.getAttribute('d') ?? '';
    } else if (tag === 'rect') {
      const rx0 = num('x');
      const ry0 = num('y');
      const rw = num('width');
      const rh = num('height');
      const rx = Math.min(num('rx', num('ry')), rw / 2);
      const ry = Math.min(num('ry', rx), rh / 2);
      d =
        rx && ry
          ? `M ${rx0 + rx} ${ry0} H ${rx0 + rw - rx} A ${rx} ${ry} 0 0 1 ${rx0 + rw} ${ry0 + ry} V ${ry0 + rh - ry} A ${rx} ${ry} 0 0 1 ${rx0 + rw - rx} ${ry0 + rh} H ${rx0 + rx} A ${rx} ${ry} 0 0 1 ${rx0} ${ry0 + rh - ry} V ${ry0 + ry} A ${rx} ${ry} 0 0 1 ${rx0 + rx} ${ry0} Z`
          : `M ${rx0} ${ry0} h ${rw} v ${rh} h ${-rw} Z`;
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx0 = num('cx');
      const cy0 = num('cy');
      const rx = tag === 'circle' ? num('r') : num('rx');
      const ry = tag === 'circle' ? rx : num('ry');
      d = `M ${cx0 - rx} ${cy0} A ${rx} ${ry} 0 1 0 ${cx0 + rx} ${cy0} A ${rx} ${ry} 0 1 0 ${cx0 - rx} ${cy0} Z`;
    } else if (tag === 'polygon' || tag === 'polyline') {
      const coords = numbers(el.getAttribute('points') ?? '');
      if (coords.length >= 4) {
        d =
          coords.reduce((acc, v, i) => acc + (i % 2 ? `${v} ` : `${i ? 'L' : 'M'} ${v} `), '') +
          (tag === 'polygon' ? 'Z' : '');
      }
    }

    if (d.trim()) emitPath(d, matrix, vecStyle);
  };

  visit(root, base, {
    fill: 'currentColor',
    stroke: 'none',
    'stroke-width': '1',
    'font-size': '8',
    'font-family': 'sans-serif',
  });

  return out;
}

/**
 * Converts Schematico DrawingPrimitive[] into normalized VectorPrimitive[] in target coordinates.
 */
export function drawingPrimitivesToVectorPrimitives(
  graphics: readonly DrawingPrimitive[],
  options: {
    sx?: number;
    sy?: number;
    ox?: number;
    oy?: number;
    foreground?: string;
    monochrome?: boolean;
  } = {}
): VectorPrimitive[] {
  const sx = options.sx ?? 1;
  const sy = options.sy ?? sx;
  const ox = options.ox ?? 0;
  const oy = options.oy ?? 0;
  const monochrome = options.monochrome ?? false;
  const tx = (v: number) => (v + ox) * sx;
  const ty = (v: number) => (v + oy) * sy;

  const out: VectorPrimitive[] = [];
  for (const g of graphics) {
    const color =
      resolveColor(options.foreground ?? g.color, options.foreground ?? '#000000', monochrome) ??
      '#000000';
    const fill =
      'fill' in g && g.fill
        ? resolveColor(options.foreground ?? g.fill, color, monochrome)
        : undefined;
    const width =
      (g.kind === 'rect' ? (g.lineWidth ?? 0.6) : 'width' in g ? (g.width ?? 0.6) : 0.5) * sx;
    const dash = 'dash' in g && g.dash?.length ? g.dash.map(n => n * sx) : undefined;
    const style: VectorStyle = {stroke: color, fill, lineWidth: width, ...(dash ? {dash} : {})};

    if (g.kind === 'line') {
      out.push({kind: 'line', x1: tx(g.x1), y1: ty(g.y1), x2: tx(g.x2), y2: ty(g.y2), style});
    } else if (g.kind === 'rect') {
      const x1 = tx(g.x);
      const y1 = ty(g.y);
      const x2 = tx(g.x + g.width);
      const y2 = ty(g.y + g.height);
      out.push({
        kind: 'polyline',
        points: [
          {x: x1, y: y1},
          {x: x2, y: y1},
          {x: x2, y: y2},
          {x: x1, y: y2},
        ],
        closed: true,
        style,
      });
    } else if (g.kind === 'circle') {
      out.push({kind: 'circle', x: tx(g.x), y: ty(g.y), radius: g.radius * sx, style});
    } else if (g.kind === 'polygon') {
      if (g.points.length >= 2) {
        out.push({
          kind: 'polyline',
          points: g.points.map(p => ({x: tx(p.x), y: ty(p.y)})),
          closed: true,
          style,
        });
      }
    } else if (g.kind === 'arc') {
      if (Math.abs(sx - sy) < 1e-6) {
        out.push({
          kind: 'arc',
          x: tx(g.x),
          y: ty(g.y),
          radius: g.radius * sx,
          startAngle: g.startAngle,
          endAngle: g.endAngle,
          counterClockwise: g.counterClockwise,
          style,
        });
      } else {
        const pts = arcPoints(g).map(p => ({x: tx(p.x), y: ty(p.y)}));
        if (pts.length >= 2) out.push({kind: 'polyline', points: pts, closed: false, style});
      }
    } else if (g.kind === 'text') {
      out.push({
        kind: 'text',
        x: tx(g.x),
        y: ty(g.y),
        text: g.text,
        size: g.size * sy,
        rotation: g.rotation ?? 0,
        anchor: g.anchor ?? 'start',
        color,
      });
    }
  }
  return out;
}

/**
 * Renders a page's CadUnderlayData into crisp SVG markup honoring layer visibility, opacity, scale, and offset.
 */
export function cadUnderlayToSvg(underlay: CadUnderlayData | undefined): string {
  if (!underlay || !underlay.visible || !underlay.graphics.length) return '';
  const visibleLayers = new Set(underlay.layers.filter(l => l.visible).map(l => l.name));
  const filtered = underlay.graphics
    .filter(item => !underlay.layers.length || visibleLayers.has(item.layer))
    .map(item => item.drawing);
  if (!filtered.length) return '';
  const opacity = Number.isFinite(underlay.opacity) ? Math.max(0.05, Math.min(1, underlay.opacity)) : 0.75;
  const scale = Number.isFinite(underlay.scale) && underlay.scale > 0 ? underlay.scale : 1;
  const ox = Number.isFinite(underlay.offsetX) ? underlay.offsetX : 0;
  const oy = Number.isFinite(underlay.offsetY) ? underlay.offsetY : 0;
  return `<g opacity="${opacity}" transform="translate(${ox},${oy}) scale(${scale})">${drawingToSvg(filtered)}</g>`;
}
