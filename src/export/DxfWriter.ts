/**
 * Native MIT-licensed ASCII DXF R2000 (AC1015) writer.
 * Produces clean, deterministic DXF files compatible with AutoCAD, BricsCAD, QCAD, LibreCAD, and dxf-parser.
 */

export type DxfLinetype = 'CONTINUOUS' | 'DASHED' | 'DASHDOT' | 'DOTTED';

export interface DxfLayerDef {
  name: string;
  aci: number;
  trueColor?: number;
  linetype?: DxfLinetype;
}

export interface DxfEntityStyle {
  layer: string;
  colorHex?: string;
  aci?: number;
  linetype?: DxfLinetype;
  lineWeightMm?: number;
}

export interface DxfAttrib {
  tag: string;
  value: string;
  x: number;
  y: number;
  height?: number;
  invisible?: boolean;
  layer?: string;
}

const ACI_PALETTE: readonly [number, number, number, number][] = [
  [1, 255, 0, 0],     // Red
  [2, 255, 255, 0],   // Yellow
  [3, 0, 255, 0],     // Green
  [4, 0, 255, 255],   // Cyan
  [5, 0, 0, 255],     // Blue
  [6, 255, 0, 255],   // Magenta
  [7, 0, 0, 0],       // White/Black (foreground)
  [8, 128, 128, 128], // Dark gray
  [9, 192, 192, 192], // Light gray
  [30, 255, 127, 0],  // Orange
  [40, 255, 191, 0],  // Amber
  [90, 0, 150, 0],    // Dark green
  [150, 0, 100, 200], // Steel blue
  [210, 150, 0, 200], // Purple
];

export function sanitizeDxfName(raw: string, fallback = 'LAYER_0'): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function encodeDxfText(raw: string): string {
  let out = '';
  for (const ch of raw.replace(/\r\n?/g, '\n')) {
    if (ch === '\n') {
      out += ' ';
      continue;
    }
    if (ch === '°') {
      out += '%%d';
      continue;
    }
    if (ch === '±') {
      out += '%%p';
      continue;
    }
    if (ch === '⌀' || ch === 'Ø') {
      out += '%%c';
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code > 126 && code <= 0xffff) {
      out += `\\U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return out;
}

export function parseHexRgb(hex?: string): [number, number, number] | undefined {
  if (!hex) return undefined;
  const m = hex.trim().match(/^#([a-f0-9]{3}|[a-f0-9]{6})$/i);
  if (!m) return undefined;
  const raw = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

export function hexToDxfColor(hex?: string, monochrome = false): {aci: number; trueColor?: number} {
  if (monochrome || !hex) return {aci: 7};
  const rgb = parseHexRgb(hex);
  if (!rgb) return {aci: 7};
  const [r, g, b] = rgb;
  // Near-black or near-white maps to ACI 7 (adapts to light/dark CAD canvas)
  if ((r < 25 && g < 25 && b < 25) || (r > 235 && g > 235 && b > 235)) {
    return {aci: 7};
  }
  let bestAci = 7;
  let bestDist = Infinity;
  for (const [aci, cr, cg, cb] of ACI_PALETTE) {
    const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestAci = aci;
    }
  }
  const trueColor = (r << 16) | (g << 8) | b;
  return {aci: bestAci, trueColor};
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.abs(n) < 1e-7 ? 0 : Number(n.toFixed(4));
  return String(rounded);
}

function lineWeightCode(mm?: number): number | undefined {
  if (!mm || !Number.isFinite(mm) || mm <= 0) return undefined;
  const standard = [5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
  const hundredths = mm * 100;
  let best = standard[0];
  let bestDiff = Math.abs(hundredths - best);
  for (const s of standard) {
    const diff = Math.abs(hundredths - s);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best;
}

class EntityBuffer {
  lines: string[] = [];
  count = 0;
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;

  constructor(private nextHandle: () => string, private ownerHandle: string, private monochrome: boolean) {}

  private track(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.minX) this.minX = x;
    if (y < this.minY) this.minY = y;
    if (x > this.maxX) this.maxX = x;
    if (y > this.maxY) this.maxY = y;
  }

  private push(code: number, value: string | number) {
    this.lines.push(String(code), String(value));
  }

  private pushCommon(entityType: string, style: DxfEntityStyle, subclass: string) {
    this.count++;
    this.push(0, entityType);
    this.push(5, this.nextHandle());
    this.push(330, this.ownerHandle);
    this.push(100, 'AcDbEntity');
    this.push(8, sanitizeDxfName(style.layer, '0'));
    if (style.linetype && style.linetype !== 'CONTINUOUS') {
      this.push(6, style.linetype);
    }
    if (style.aci !== undefined) {
      this.push(62, style.aci);
    } else if (style.colorHex) {
      const c = hexToDxfColor(style.colorHex, this.monochrome);
      this.push(62, c.aci);
      if (c.trueColor !== undefined && !this.monochrome) {
        this.push(420, c.trueColor);
      }
    }
    const lw = lineWeightCode(style.lineWeightMm);
    if (lw !== undefined) {
      this.push(370, lw);
    }
    this.push(100, subclass);
  }

  addLine(x1: number, y1: number, x2: number, y2: number, style: DxfEntityStyle) {
    if (![x1, y1, x2, y2].every(Number.isFinite)) return;
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return;
    this.track(x1, y1);
    this.track(x2, y2);
    this.pushCommon('LINE', style, 'AcDbLine');
    this.push(10, fmt(x1));
    this.push(20, fmt(y1));
    this.push(30, '0');
    this.push(11, fmt(x2));
    this.push(21, fmt(y2));
    this.push(31, '0');
  }

  addPolyline(points: readonly {x: number; y: number}[], closed: boolean, style: DxfEntityStyle) {
    const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (valid.length < 2) return;
    for (const p of valid) this.track(p.x, p.y);
    this.pushCommon('LWPOLYLINE', style, 'AcDbPolyline');
    this.push(90, valid.length);
    this.push(70, closed ? 1 : 0);
    for (const p of valid) {
      this.push(10, fmt(p.x));
      this.push(20, fmt(p.y));
    }
  }

  addCircle(cx: number, cy: number, radius: number, style: DxfEntityStyle) {
    if (![cx, cy, radius].every(Number.isFinite) || radius <= 1e-6) return;
    this.track(cx - radius, cy - radius);
    this.track(cx + radius, cy + radius);
    this.pushCommon('CIRCLE', style, 'AcDbCircle');
    this.push(10, fmt(cx));
    this.push(20, fmt(cy));
    this.push(30, '0');
    this.push(40, fmt(radius));
  }

  addArc(cx: number, cy: number, radius: number, startAngleDeg: number, endAngleDeg: number, style: DxfEntityStyle) {
    if (![cx, cy, radius, startAngleDeg, endAngleDeg].every(Number.isFinite) || radius <= 1e-6) return;
    this.track(cx - radius, cy - radius);
    this.track(cx + radius, cy + radius);
    const norm = (a: number) => ((a % 360) + 360) % 360;
    this.pushCommon('ARC', style, 'AcDbCircle');
    this.push(10, fmt(cx));
    this.push(20, fmt(cy));
    this.push(30, '0');
    this.push(40, fmt(radius));
    this.push(100, 'AcDbArc');
    this.push(50, fmt(norm(startAngleDeg)));
    this.push(51, fmt(norm(endAngleDeg)));
  }

  addText(
    x: number,
    y: number,
    height: number,
    text: string,
    style: DxfEntityStyle,
    options: {
      rotationDeg?: number;
      hAlign?: 'left' | 'center' | 'right';
      vAlign?: 'baseline' | 'middle';
    } = {}
  ) {
    const encoded = encodeDxfText(text);
    if (!encoded.trim() || ![x, y, height].every(Number.isFinite) || height <= 0) return;
    this.track(x, y);
    this.track(x + encoded.length * height * 0.6, y + height);
    const hAlign = options.hAlign ?? 'left';
    const vAlign = options.vAlign ?? 'baseline';
    const hCode = hAlign === 'center' ? 1 : hAlign === 'right' ? 2 : 0;
    const vCode = vAlign === 'middle' ? 2 : 0;

    this.pushCommon('TEXT', style, 'AcDbText');
    this.push(10, fmt(x));
    this.push(20, fmt(y));
    this.push(30, '0');
    this.push(40, fmt(Math.max(0.5, height)));
    this.push(1, encoded);
    if (options.rotationDeg) {
      this.push(50, fmt(((options.rotationDeg % 360) + 360) % 360));
    }
    this.push(7, 'STANDARD');
    if (hCode !== 0) {
      this.push(72, hCode);
    }
    if (hCode !== 0 || vCode !== 0) {
      this.push(11, fmt(x));
      this.push(21, fmt(y));
      this.push(31, '0');
    }
    this.push(100, 'AcDbText');
    if (vCode !== 0) {
      this.push(73, vCode);
    }
  }

  addInsert(
    blockName: string,
    x: number,
    y: number,
    style: DxfEntityStyle,
    options: {
      scaleX?: number;
      scaleY?: number;
      rotationDeg?: number;
      attribs?: readonly DxfAttrib[];
    } = {}
  ) {
    if (![x, y].every(Number.isFinite)) return;
    this.track(x, y);
    const hasAttribs = Boolean(options.attribs?.length);
    this.pushCommon('INSERT', style, 'AcDbBlockReference');
    if (hasAttribs) this.push(66, 1);
    this.push(2, sanitizeDxfName(blockName, 'SYM'));
    this.push(10, fmt(x));
    this.push(20, fmt(y));
    this.push(30, '0');
    if (options.scaleX !== undefined && options.scaleX !== 1) this.push(41, fmt(options.scaleX));
    if (options.scaleY !== undefined && options.scaleY !== 1) this.push(42, fmt(options.scaleY));
    if (options.rotationDeg) this.push(50, fmt(((options.rotationDeg % 360) + 360) % 360));

    if (hasAttribs) {
      for (const attr of options.attribs!) {
        const val = encodeDxfText(attr.value);
        const tag = sanitizeDxfName(attr.tag, 'TAG').toUpperCase();
        this.push(0, 'ATTRIB');
        this.push(5, this.nextHandle());
        this.push(330, this.ownerHandle);
        this.push(100, 'AcDbEntity');
        this.push(8, sanitizeDxfName(attr.layer ?? style.layer, '0'));
        this.push(100, 'AcDbText');
        this.push(10, fmt(attr.x));
        this.push(20, fmt(attr.y));
        this.push(30, '0');
        this.push(40, fmt(attr.height ?? 2.2));
        this.push(1, val);
        this.push(7, 'STANDARD');
        this.push(100, 'AcDbAttribute');
        this.push(2, tag);
        this.push(70, attr.invisible === false ? 0 : 1);
      }
      this.push(0, 'SEQEND');
      this.push(5, this.nextHandle());
      this.push(330, this.ownerHandle);
      this.push(100, 'AcDbEntity');
      this.push(8, sanitizeDxfName(style.layer, '0'));
    }
  }
}

export class DxfWriter {
  private handleSeq = 0x100;
  private layers = new Map<string, DxfLayerDef>();
  private blocks = new Map<string, {name: string; recordHandle: string; buffer: EntityBuffer}>();
  private modelSpace: EntityBuffer;

  constructor(private monochrome = false) {
    this.modelSpace = new EntityBuffer(() => this.nextHandle(), '1F', monochrome);
    this.ensureLayer({name: '0', aci: 7, linetype: 'CONTINUOUS'});
  }

  private nextHandle(): string {
    return (this.handleSeq++).toString(16).toUpperCase();
  }

  ensureLayer(def: DxfLayerDef): string {
    const name = sanitizeDxfName(def.name, '0');
    if (!this.layers.has(name)) {
      this.layers.set(name, {
        name,
        aci: this.monochrome ? 7 : def.aci || 7,
        trueColor: this.monochrome ? undefined : def.trueColor,
        linetype: def.linetype ?? 'CONTINUOUS',
      });
    }
    return name;
  }

  defineBlock(rawName: string, populate: (blk: EntityBuffer) => void): string {
    const name = sanitizeDxfName(rawName, 'SYM');
    if (this.blocks.has(name)) return name;
    const recordHandle = this.nextHandle();
    const buffer = new EntityBuffer(() => this.nextHandle(), recordHandle, this.monochrome);
    populate(buffer);
    this.blocks.set(name, {name, recordHandle, buffer});
    return name;
  }

  hasBlock(rawName: string): boolean {
    return this.blocks.has(sanitizeDxfName(rawName, 'SYM'));
  }

  get model(): EntityBuffer {
    return this.modelSpace;
  }

  get entityCount(): number {
    return this.modelSpace.count;
  }

  toDxfString(): string {
    const out: string[] = [];
    const p = (code: number, value: string | number) => out.push(String(code), String(value));

    const minX = Number.isFinite(this.modelSpace.minX) ? this.modelSpace.minX : 0;
    const minY = Number.isFinite(this.modelSpace.minY) ? this.modelSpace.minY : 0;
    const maxX = Number.isFinite(this.modelSpace.maxX) ? this.modelSpace.maxX : 420;
    const maxY = Number.isFinite(this.modelSpace.maxY) ? this.modelSpace.maxY : 297;

    // 1. HEADER
    p(0, 'SECTION');
    p(2, 'HEADER');
    p(9, '$ACADVER'); p(1, 'AC1015');
    p(9, '$DWGCODEPAGE'); p(3, 'ANSI_1252');
    p(9, '$INSUNITS'); p(70, 4); // Millimeters
    p(9, '$MEASUREMENT'); p(70, 1); // Metric
    p(9, '$HANDSEED'); p(5, (this.handleSeq + 0x100).toString(16).toUpperCase());
    p(9, '$EXTMIN'); p(10, fmt(minX)); p(20, fmt(minY)); p(30, '0');
    p(9, '$EXTMAX'); p(10, fmt(maxX)); p(20, fmt(maxY)); p(30, '0');
    p(9, '$LIMMIN'); p(10, fmt(minX)); p(20, fmt(minY));
    p(9, '$LIMMAX'); p(10, fmt(maxX)); p(20, fmt(maxY));
    p(0, 'ENDSEC');

    // 2. TABLES
    p(0, 'SECTION');
    p(2, 'TABLES');

    // LTYPE Table
    const ltypes: Array<{name: string; desc: string; pattern: number[]}> = [
      {name: 'BYBLOCK', desc: '', pattern: []},
      {name: 'BYLAYER', desc: '', pattern: []},
      {name: 'CONTINUOUS', desc: 'Solid line', pattern: []},
      {name: 'DASHED', desc: 'Dashed __ __ __', pattern: [4, -2]},
      {name: 'DASHDOT', desc: 'Dash dot __ . __', pattern: [6, -2, 0, -2]},
      {name: 'DOTTED', desc: 'Dotted . . .', pattern: [0, -2]},
    ];
    p(0, 'TABLE');
    p(2, 'LTYPE');
    p(5, '5');
    p(100, 'AcDbSymbolTable');
    p(70, ltypes.length);
    for (const lt of ltypes) {
      p(0, 'LTYPE');
      p(5, this.nextHandle());
      p(330, '5');
      p(100, 'AcDbSymbolTableRecord');
      p(100, 'AcDbLinetypeTableRecord');
      p(2, lt.name);
      p(70, 0);
      p(3, lt.desc);
      p(72, 65);
      p(73, lt.pattern.length);
      p(40, fmt(lt.pattern.reduce((s, v) => s + Math.abs(v), 0)));
      for (const seg of lt.pattern) {
        p(49, fmt(seg));
        p(74, 0);
      }
    }
    p(0, 'ENDTAB');

    // LAYER Table
    p(0, 'TABLE');
    p(2, 'LAYER');
    p(5, '2');
    p(100, 'AcDbSymbolTable');
    p(70, this.layers.size);
    for (const layer of this.layers.values()) {
      p(0, 'LAYER');
      p(5, this.nextHandle());
      p(330, '2');
      p(100, 'AcDbSymbolTableRecord');
      p(100, 'AcDbLayerTableRecord');
      p(2, layer.name);
      p(70, 0);
      p(62, layer.aci);
      if (layer.trueColor !== undefined) p(420, layer.trueColor);
      p(6, layer.linetype ?? 'CONTINUOUS');
      p(370, -3);
      p(390, 'F');
    }
    p(0, 'ENDTAB');

    // STYLE Table
    p(0, 'TABLE');
    p(2, 'STYLE');
    p(5, '3');
    p(100, 'AcDbSymbolTable');
    p(70, 1);
    p(0, 'STYLE');
    p(5, this.nextHandle());
    p(330, '3');
    p(100, 'AcDbSymbolTableRecord');
    p(100, 'AcDbTextStyleTableRecord');
    p(2, 'STANDARD');
    p(70, 0);
    p(40, '0');
    p(41, '1');
    p(50, '0');
    p(71, 0);
    p(42, '2.5');
    p(3, 'txt');
    p(4, '');
    p(0, 'ENDTAB');

    // BLOCK_RECORD Table
    p(0, 'TABLE');
    p(2, 'BLOCK_RECORD');
    p(5, '1');
    p(100, 'AcDbSymbolTable');
    p(70, 2 + this.blocks.size);
    for (const [handle, name] of [
      ['1F', '*Model_Space'],
      ['1B', '*Paper_Space'],
    ] as const) {
      p(0, 'BLOCK_RECORD');
      p(5, handle);
      p(330, '1');
      p(100, 'AcDbSymbolTableRecord');
      p(100, 'AcDbBlockTableRecord');
      p(2, name);
    }
    for (const blk of this.blocks.values()) {
      p(0, 'BLOCK_RECORD');
      p(5, blk.recordHandle);
      p(330, '1');
      p(100, 'AcDbSymbolTableRecord');
      p(100, 'AcDbBlockTableRecord');
      p(2, blk.name);
    }
    p(0, 'ENDTAB');
    p(0, 'ENDSEC');

    // 3. BLOCKS
    p(0, 'SECTION');
    p(2, 'BLOCKS');
    for (const [owner, name] of [
      ['1F', '*Model_Space'],
      ['1B', '*Paper_Space'],
    ] as const) {
      p(0, 'BLOCK');
      p(5, this.nextHandle());
      p(330, owner);
      p(100, 'AcDbEntity');
      p(8, '0');
      p(100, 'AcDbBlockBegin');
      p(2, name);
      p(70, 0);
      p(10, '0'); p(20, '0'); p(30, '0');
      p(3, name);
      p(1, '');
      p(0, 'ENDBLK');
      p(5, this.nextHandle());
      p(330, owner);
      p(100, 'AcDbEntity');
      p(8, '0');
      p(100, 'AcDbBlockEnd');
    }

    for (const blk of this.blocks.values()) {
      p(0, 'BLOCK');
      p(5, this.nextHandle());
      p(330, blk.recordHandle);
      p(100, 'AcDbEntity');
      p(8, '0');
      p(100, 'AcDbBlockBegin');
      p(2, blk.name);
      p(70, 0);
      p(10, '0'); p(20, '0'); p(30, '0');
      p(3, blk.name);
      p(1, '');
      out.push(...blk.buffer.lines);
      p(0, 'ENDBLK');
      p(5, this.nextHandle());
      p(330, blk.recordHandle);
      p(100, 'AcDbEntity');
      p(8, '0');
      p(100, 'AcDbBlockEnd');
    }
    p(0, 'ENDSEC');

    // 4. ENTITIES
    p(0, 'SECTION');
    p(2, 'ENTITIES');
    out.push(...this.modelSpace.lines);
    p(0, 'ENDSEC');

    // 5. OBJECTS (minimal root dictionary for AC1015 compatibility)
    p(0, 'SECTION');
    p(2, 'OBJECTS');
    p(0, 'DICTIONARY');
    p(5, 'C');
    p(100, 'AcDbDictionary');
    p(281, 1);
    p(3, 'ACAD_GROUP');
    p(350, 'D');
    p(0, 'DICTIONARY');
    p(5, 'D');
    p(330, 'C');
    p(100, 'AcDbDictionary');
    p(281, 1);
    p(0, 'ENDSEC');

    p(0, 'EOF');
    return out.join('\r\n') + '\r\n';
  }
}
