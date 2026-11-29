import JSZip from 'jszip';
import type {Page, PlacedComponent, Project} from '../model/types';
import {getSymbolForComponent} from '../model/symbols';
import {prepareProjectPresentation} from '../model/PresentationNaming';
import {defaultPlotFrame, fitFrameText, frameTextCell, frameTextValue} from '../model/PlotFrame';
import {boxDrawing} from '../model/DeviceBox';
import {cableDrawing} from '../model/CableDefinition';
import {gridForPage} from '../model/DrawingGrid';
import {wirePinDirection, wirePolyline} from '../model/WireRouting';
import {
  connectionCutouts,
  connectionGraphicWires,
  isConnectionGraphic,
  supersededConnectionGraphics,
  visibleWireSegments,
} from '../model/ConnectionGraphics';
import {interruptionLabelPosition, isConnectionSymbol, isInterruptionSymbol} from '../model/ConnectionSymbols';
import {rotatedLocalPoint, standardTerminalId} from '../model/SymbolGeometry';
import {
  componentBmkText,
  computeAdditionalTextPosition,
  computeBmkPosition,
  computeFunctionTextPosition,
  computePinLabelPosition,
  computeTechnicalDataPosition,
  terminalDesignation,
  terminalFunctionLabels,
  wrapLabelText,
} from '../model/LabelLayout';
import {AutoconnectEngine} from '../model/AutoconnectEngine';
import {arcPoints, rotateDrawing} from '../model/ImportedDrawing';
import {calculateArcControlPoint, getAutoSymbolScale} from '../model/FloorPlanRenderer';
import {cabinetBounds, type CabinetLayout} from '../model/CabinetLayout';
import {
  drawingPrimitivesToVectorPrimitives,
  svgToVectorPrimitives,
  type VectorPrimitive,
} from './VectorScene';
import {DxfWriter, sanitizeDxfName, type DxfLinetype} from './DxfWriter';

export interface DxfExportOptions {
  paperFormat: 'a3' | 'a4';
  colorMode: 'color' | 'monochrome';
  pageRange: 'all' | 'current' | 'selected';
  currentPageId?: string;
  selectedPageIds?: string[];
  includePlotFrame: boolean;
  includeUnderlay: boolean;
  useBlocks: boolean;
  floorPlanScaleMode: 'sheet' | 'real_1_1';
  multiPageMode: 'zip' | 'single_modelspace';
  sheetSpacingMm?: number;
  includeCabinetIds?: string[];
}

export interface DxfExportResult {
  filename: string;
  mime: string;
  bytes: Uint8Array;
  files: {name: string; dxf: string}[];
  summary: {pages: number; cabinets: number; entities: number};
}

const LAYERS = {
  FRAME: {name: 'SCHEMATICO_RAHMEN', aci: 8, linetype: 'CONTINUOUS' as DxfLinetype},
  SYMBOLS: {name: 'SCHEMATICO_SCHALTZEICHEN', aci: 7, linetype: 'CONTINUOUS' as DxfLinetype},
  WIRES: {name: 'SCHEMATICO_LEITUNGEN', aci: 1, linetype: 'CONTINUOUS' as DxfLinetype},
  CABLES: {name: 'SCHEMATICO_KABEL', aci: 6, linetype: 'CONTINUOUS' as DxfLinetype},
  TEXTS: {name: 'SCHEMATICO_TEXTE', aci: 3, linetype: 'CONTINUOUS' as DxfLinetype},
  BOXES: {name: 'SCHEMATICO_KAESTEN', aci: 4, linetype: 'DASHED' as DxfLinetype},
  FP_WALLS: {name: 'SCHEMATICO_GRUNDRISS_WAENDE', aci: 7, linetype: 'CONTINUOUS' as DxfLinetype},
  FP_OPENINGS: {name: 'SCHEMATICO_GRUNDRISS_OEFFNUNGEN', aci: 4, linetype: 'CONTINUOUS' as DxfLinetype},
  FP_ROOMS: {name: 'SCHEMATICO_GRUNDRISS_RAEUME', aci: 8, linetype: 'CONTINUOUS' as DxfLinetype},
  FP_WIRES: {name: 'SCHEMATICO_GRUNDRISS_LEITUNGEN', aci: 5, linetype: 'CONTINUOUS' as DxfLinetype},
  CAB_PLATE: {name: 'SCHEMATICO_SCHALTSCHRANK_PLATTE', aci: 8, linetype: 'CONTINUOUS' as DxfLinetype},
  CAB_RAILS: {name: 'SCHEMATICO_SCHALTSCHRANK_HUTSCHIENEN', aci: 4, linetype: 'CONTINUOUS' as DxfLinetype},
  CAB_DUCTS: {name: 'SCHEMATICO_SCHALTSCHRANK_KANAELE', aci: 9, linetype: 'CONTINUOUS' as DxfLinetype},
  CAB_DEVICES: {name: 'SCHEMATICO_SCHALTSCHRANK_GERAETE', aci: 5, linetype: 'CONTINUOUS' as DxfLinetype},
  UNDERLAY: {name: 'SCHEMATICO_HINTERGRUND', aci: 8, linetype: 'CONTINUOUS' as DxfLinetype},
};

function dashToLinetype(dash?: number[]): DxfLinetype {
  if (!dash?.length) return 'CONTINUOUS';
  if (dash.length >= 4) return 'DASHDOT';
  if (dash[0] <= 1.2) return 'DOTTED';
  return 'DASHED';
}

function potentialHex(potential: string, explicitColor?: string): string {
  if (explicitColor && /^#[0-9a-f]{3,6}$/i.test(explicitColor)) return explicitColor;
  const p = (potential || '').toUpperCase();
  if (p.includes('PE') || p.includes('GND')) return '#16a34a';
  if (p === 'N' || p.startsWith('N_') || p.includes('NEUTRAL')) return '#2563eb';
  if (p.includes('L1')) return '#92400e';
  if (p.includes('L2')) return '#111827';
  if (p.includes('L3')) return '#4b5563';
  if (p.includes('24V') || p.includes('+')) return '#dc2626';
  if (p.includes('0V') || p.includes('-')) return '#1d4ed8';
  return '#b91c1c';
}

function getPinCoords(page: Page, compId: string, pinId: string, project: Project): {x: number; y: number} | null {
  const comp = page.components.find(c => c.id === compId);
  if (!comp) return null;
  const sym = getSymbolForComponent(comp, project);
  if (!sym) return null;
  const pin = sym.pins.find(p => p.id === pinId);
  if (!pin) return null;
  const s =
    comp.scale ??
    (page.floorPlan
      ? (page.floorPlan.symbolScale ?? getAutoSymbolScale(page.floorPlan.scale?.scaleRatio))
      : 1);
  const info = AutoconnectEngine.getRotatedPinInfo(comp, pin, sym, s);
  return {x: info.worldX, y: info.worldY};
}

function emitVectorPrimitives(
  target: DxfWriter['model'],
  primitives: readonly VectorPrimitive[],
  layer: string,
  originX: number,
  sheetHeight: number,
  colorMode: 'color' | 'monochrome'
) {
  const mapX = (x: number) => originX + x;
  const mapY = (y: number) => sheetHeight - y;

  for (const prim of primitives) {
    if (prim.kind === 'line') {
      target.addLine(mapX(prim.x1), mapY(prim.y1), mapX(prim.x2), mapY(prim.y2), {
        layer,
        colorHex: colorMode === 'color' ? prim.style.stroke : undefined,
        linetype: dashToLinetype(prim.style.dash),
        lineWeightMm: prim.style.lineWidth,
      });
    } else if (prim.kind === 'polyline') {
      target.addPolyline(
        prim.points.map(pt => ({x: mapX(pt.x), y: mapY(pt.y)})),
        prim.closed,
        {
          layer,
          colorHex: colorMode === 'color' ? (prim.style.stroke ?? prim.style.fill) : undefined,
          linetype: dashToLinetype(prim.style.dash),
          lineWeightMm: prim.style.lineWidth,
        }
      );
    } else if (prim.kind === 'circle') {
      target.addCircle(mapX(prim.x), mapY(prim.y), prim.radius, {
        layer,
        colorHex: colorMode === 'color' ? (prim.style.stroke ?? prim.style.fill) : undefined,
        linetype: dashToLinetype(prim.style.dash),
        lineWeightMm: prim.style.lineWidth,
      });
    } else if (prim.kind === 'arc') {
      // Sample arc to exact polyline so mirrored/CCW SVG angles always match visually in every CAD viewer
      const pts = arcPoints({
        kind: 'arc',
        x: prim.x,
        y: prim.y,
        radius: prim.radius,
        startAngle: prim.startAngle,
        endAngle: prim.endAngle,
        counterClockwise: prim.counterClockwise,
        color: prim.style.stroke ?? '#000000',
      });
      target.addPolyline(
        pts.map(pt => ({x: mapX(pt.x), y: mapY(pt.y)})),
        false,
        {
          layer,
          colorHex: colorMode === 'color' ? prim.style.stroke : undefined,
          linetype: dashToLinetype(prim.style.dash),
          lineWeightMm: prim.style.lineWidth,
        }
      );
    } else if (prim.kind === 'text') {
      const hAlign = prim.anchor === 'middle' ? 'center' : prim.anchor === 'end' ? 'right' : 'left';
      target.addText(mapX(prim.x), mapY(prim.y), Math.max(0.8, prim.size * 0.8), prim.text, {
        layer,
        colorHex: colorMode === 'color' ? prim.color : undefined,
      }, {
        rotationDeg: -(prim.rotation ?? 0),
        hAlign,
        vAlign: prim.baseline === 'middle' ? 'middle' : 'baseline',
      });
    }
  }
}

function registerStandardLayers(writer: DxfWriter) {
  for (const def of Object.values(LAYERS)) {
    writer.ensureLayer(def);
  }
}

function renderPageIntoDxf(
  writer: DxfWriter,
  project: Project,
  page: Page,
  options: DxfExportOptions,
  originX: number
): {widthMm: number; heightMm: number} {
  registerStandardLayers(writer);

  const isA3 = options.paperFormat === 'a3';
  const defaultWidthMm = isA3 ? 420 : 297;
  const defaultHeightMm = isA3 ? 297 : 210;

  // Real 1:1 mm architectural scaling for floor plan pages when requested
  const useRealFloorScale =
    options.floorPlanScaleMode === 'real_1_1' &&
    Boolean(page.floorPlan?.scale?.pixelPerMeter && page.floorPlan.scale.pixelPerMeter > 0);
  const sx = useRealFloorScale
    ? 1000 / page.floorPlan!.scale.pixelPerMeter
    : defaultWidthMm / page.plotFrame.width;
  const sy = useRealFloorScale
    ? 1000 / page.floorPlan!.scale.pixelPerMeter
    : defaultHeightMm / page.plotFrame.height;
  const sheetWidthMm = page.plotFrame.width * sx;
  const sheetHeightMm = page.plotFrame.height * sy;

  const mapX = (x: number) => originX + x * sx;
  const mapY = (y: number) => sheetHeightMm - y * sy;

  // 1. Normblatt / Plot Frame (skipped in real 1:1 architectural floor plan mode)
  if (options.includePlotFrame && !useRealFloorScale) {
    const tpl = project.plotFrameTemplate ?? defaultPlotFrame(project.language ?? 'de');
    const fsx = sheetWidthMm / tpl.width;
    const fsy = sheetHeightMm / tpl.height;
    const frameVec = drawingPrimitivesToVectorPrimitives(tpl.graphics, {
      sx: fsx,
      sy: fsy,
      foreground: '#475569',
      monochrome: options.colorMode === 'monochrome',
    });
    emitVectorPrimitives(writer.model, frameVec, LAYERS.FRAME.name, originX, sheetHeightMm, options.colorMode);

    for (const ft of tpl.texts) {
      const val = frameTextValue(ft, page, project, tpl);
      if (!val) continue;
      const fit = fitFrameText(val, ft, frameTextCell(ft, tpl));
      const hAlign = ft.anchor === 'middle' ? 'center' : ft.anchor === 'end' ? 'right' : 'left';
      fit.lines.forEach((line, idx) => {
        writer.model.addText(
          originX + fit.x * fsx,
          sheetHeightMm - (fit.y + idx * fit.size * 1.2) * fsy,
          Math.max(1.2, fit.size * fsy * 0.8),
          line,
          {layer: LAYERS.FRAME.name},
          {hAlign}
        );
      });
    }
  }

  // 2. Imported CAD Vector Underlay (preserving original layer names)
  if (options.includeUnderlay && page.cadUnderlay?.visible && page.cadUnderlay.graphics.length) {
    const visibleLayers = new Set(page.cadUnderlay.layers.filter(l => l.visible).map(l => l.name));
    const uScale = page.cadUnderlay.scale > 0 ? page.cadUnderlay.scale : 1;
    for (const item of page.cadUnderlay.graphics) {
      if (page.cadUnderlay.layers.length && !visibleLayers.has(item.layer)) continue;
      const layerName = writer.ensureLayer({
        name: `REF_${sanitizeDxfName(item.layer, '0')}`,
        aci: 8,
      });
      const vec = drawingPrimitivesToVectorPrimitives([item.drawing], {
        sx: sx * uScale,
        sy: sy * uScale,
        ox: page.cadUnderlay.offsetX / uScale,
        oy: page.cadUnderlay.offsetY / uScale,
        monochrome: options.colorMode === 'monochrome',
      });
      emitVectorPrimitives(writer.model, vec, layerName, originX, sheetHeightMm, options.colorMode);
    }
  }

  // 3. Floor Plan (Walls, Openings, Rooms, Curved Installation Wires)
  if (page.floorPlan) {
    const fp = page.floorPlan;
    const ppm = fp.scale?.pixelPerMeter || 50;

    // Rooms
    for (const room of fp.rooms ?? []) {
      if (room.polygon.length >= 3) {
        writer.model.addPolyline(
          room.polygon.map(pt => ({x: mapX(pt.x), y: mapY(pt.y)})),
          true,
          {layer: LAYERS.FP_ROOMS.name}
        );
        if (fp.showRoomLabels !== false && room.name) {
          const cx = room.polygon.reduce((s, pt) => s + pt.x, 0) / room.polygon.length;
          const cy = room.polygon.reduce((s, pt) => s + pt.y, 0) / room.polygon.length;
          writer.model.addText(
            mapX(cx),
            mapY(cy),
            Math.max(2.5, 10 * sy),
            room.areaM2 ? `${room.name} (${room.areaM2.toFixed(1)} m2)` : room.name,
            {layer: LAYERS.FP_ROOMS.name},
            {hAlign: 'center', vAlign: 'middle'}
          );
        }
      }
    }

    // Walls (exported as closed wall outline rectangles)
    for (const wall of fp.walls) {
      const dx = wall.end.x - wall.start.x;
      const dy = wall.end.y - wall.start.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const thickPx = wall.thickness < 2 ? wall.thickness * ppm : wall.thickness;
      const half = thickPx / 2;
      const nx = (-dy / len) * half;
      const ny = (dx / len) * half;
      writer.model.addPolyline(
        [
          {x: mapX(wall.start.x + nx), y: mapY(wall.start.y + ny)},
          {x: mapX(wall.end.x + nx), y: mapY(wall.end.y + ny)},
          {x: mapX(wall.end.x - nx), y: mapY(wall.end.y - ny)},
          {x: mapX(wall.start.x - nx), y: mapY(wall.start.y - ny)},
        ],
        true,
        {layer: LAYERS.FP_WALLS.name, lineWeightMm: wall.isExterior ? 0.5 : 0.35}
      );
    }

    // Openings (doors / windows)
    for (const op of fp.openings) {
      const halfW = (op.width < 5 ? op.width * ppm : op.width) / 2;
      const horiz = op.orientation !== 'vertical';
      const x1 = horiz ? op.center.x - halfW : op.center.x;
      const y1 = horiz ? op.center.y : op.center.y - halfW;
      const x2 = horiz ? op.center.x + halfW : op.center.x;
      const y2 = horiz ? op.center.y : op.center.y + halfW;
      writer.model.addLine(mapX(x1), mapY(y1), mapX(x2), mapY(y2), {
        layer: LAYERS.FP_OPENINGS.name,
        lineWeightMm: 0.25,
      });
    }

    // Curved Installation Arc Wires
    const circuitsById = new Map((fp.circuits ?? []).map(c => [c.id, c]));
    for (const arcWire of fp.arcWires ?? []) {
      const c1 = page.components.find(c => c.id === arcWire.fromComponentId);
      const c2 = page.components.find(c => c.id === arcWire.toComponentId);
      if (!c1 || !c2) continue;
      const s1 = getSymbolForComponent(c1, project);
      const s2 = getSymbolForComponent(c2, project);
      const scale1 = c1.scale ?? fp.symbolScale ?? getAutoSymbolScale(fp.scale?.scaleRatio);
      const scale2 = c2.scale ?? fp.symbolScale ?? getAutoSymbolScale(fp.scale?.scaleRatio);
      const p1 = {x: c1.x + ((s1?.width ?? 20) * scale1) / 2, y: c1.y + ((s1?.height ?? 20) * scale1) / 2};
      const p2 = {x: c2.x + ((s2?.width ?? 20) * scale2) / 2, y: c2.y + ((s2?.height ?? 20) * scale2) / 2};
      const ctrl = calculateArcControlPoint(p1, p2, arcWire.curvature ?? 0.25);
      const pts: {x: number; y: number}[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        pts.push({
          x: mapX(u * u * p1.x + 2 * u * t * ctrl.x + t * t * p2.x),
          y: mapY(u * u * p1.y + 2 * u * t * ctrl.y + t * t * p2.y),
        });
      }
      const circuit = arcWire.circuitId ? circuitsById.get(arcWire.circuitId) : undefined;
      writer.model.addPolyline(pts, false, {
        layer: LAYERS.FP_WIRES.name,
        colorHex: options.colorMode === 'color' ? (circuit?.color ?? '#2563eb') : undefined,
        lineWeightMm: 0.3,
      });
    }
  }

  // 4. Structure Boxes (Ortskästen / Geräte-Kästen)
  for (const box of page.boxes ?? []) {
    const vec = drawingPrimitivesToVectorPrimitives(boxDrawing(box), {
      sx,
      sy,
      monochrome: options.colorMode === 'monochrome',
    });
    emitVectorPrimitives(writer.model, vec, LAYERS.BOXES.name, originX, sheetHeightMm, options.colorMode);
  }

  // 5. Wires
  const cutouts = connectionCutouts(page, project);
  for (const wire of page.wires) {
    const p1 = getPinCoords(page, wire.from.componentId, wire.from.pinId, project);
    const p2 = getPinCoords(page, wire.to.componentId, wire.to.pinId, project);
    if (!p1 || !p2) continue;
    const points = wirePolyline(
      p1,
      p2,
      wire.waypoints,
      wirePinDirection(page, project, wire.from),
      wirePinDirection(page, project, wire.to),
      page.components.find(c => c.id === wire.from.componentId)?.symbolId === 'potential_rail_source',
      gridForPage(page)
    );
    const colorHex =
      options.colorMode === 'color' ? potentialHex(wire.potential, wire.color) : undefined;
    for (const [a, b] of visibleWireSegments(points, cutouts)) {
      writer.model.addLine(mapX(a.x), mapY(a.y), mapX(b.x), mapY(b.y), {
        layer: LAYERS.WIRES.name,
        colorHex,
        lineWeightMm: Math.max(0.25, (wire.lineWidth ?? 2) * sx),
      });
    }
  }

  // 6. Components (as BLOCK+INSERT+ATTRIB or exploded vectors) + Labels
  const superseded = supersededConnectionGraphics(page, project);
  const graphicWires = connectionGraphicWires(page, project);
  const isFloorPlan = Boolean(page.floorPlan);
  const hideLabels = isFloorPlan && page.floorPlan?.hideSymbolLabels !== false;

  for (const comp of page.components) {
    const sym = getSymbolForComponent(comp, project);
    if (!sym) continue;
    const s =
      comp.scale ??
      (isFloorPlan
        ? (page.floorPlan?.symbolScale ?? getAutoSymbolScale(page.floorPlan?.scale?.scaleRatio))
        : 1);
    const compW = sym.width * sx * s;
    const compH = sym.height * sy * s;
    const routingGlyph = isConnectionGraphic(comp, sym);
    const isInterruption = isInterruptionSymbol(sym);
    const isConnection =
      isInterruption ||
      (!sym.importedGraphics &&
        (sym.category === 'connections' ||
          isConnectionSymbol(sym) ||
          sym.id.startsWith('potential_arrow') ||
          sym.id === 'potential_rail_source'));
    const isTerminal = standardTerminalId(sym) === 'terminal_single';

    const connectedWire =
      graphicWires.get(comp.id) ??
      page.wires.find(w => w.from.componentId === comp.id || w.to.componentId === comp.id);
    const potColor = potentialHex(connectedWire?.potential || comp.functionText || '', connectedWire?.color);
    const foreground =
      comp.deviceBox?.color ?? (routingGlyph || isConnection ? potColor : '#000000');

    if (!superseded.has(comp.id) && comp.source?.routingUsed !== false) {
      if (options.useBlocks && !isConnection) {
        const blockName = sanitizeDxfName(`SYM_${sym.id}`, 'SYM');
        if (!writer.hasBlock(blockName)) {
          writer.defineBlock(blockName, blk => {
            const localPrims = sym.importedGraphics
              ? drawingPrimitivesToVectorPrimitives(sym.importedGraphics, {
                  sx,
                  sy,
                  ox: -sym.width / 2,
                  oy: -sym.height / 2,
                  foreground: '#000000',
                  monochrome: options.colorMode === 'monochrome',
                })
              : svgToVectorPrimitives(sym.svgContent, {
                  x: (-sym.width * sx) / 2,
                  y: (-sym.height * sy) / 2,
                  width: sym.width * sx,
                  height: sym.height * sy,
                  symbolWidth: sym.width,
                  symbolHeight: sym.height,
                  rotation: 0,
                  foreground: '#000000',
                  monochrome: options.colorMode === 'monochrome',
                });
            // Block local space has origin (0,0) at symbol center, Y-up
            emitVectorPrimitives(blk, localPrims, LAYERS.SYMBOLS.name, 0, 0, options.colorMode);
          });
        }

        const centerX = mapX(comp.x + (sym.width * s) / 2);
        const centerY = mapY(comp.y + (sym.height * s) / 2);
        const attribs = buildComponentAttribs(comp, centerX, centerY);
        writer.model.addInsert(blockName, centerX, centerY, {layer: LAYERS.SYMBOLS.name}, {
          scaleX: s,
          scaleY: s,
          rotationDeg: -comp.rotation,
          attribs,
        });
      } else if (sym.importedGraphics) {
        const vec = drawingPrimitivesToVectorPrimitives(
          rotateDrawing(sym.importedGraphics, comp.rotation, sym.width, sym.height),
          {
            sx: sx * s,
            sy: sy * s,
            ox: comp.x / s,
            oy: comp.y / s,
            foreground,
            monochrome: options.colorMode === 'monochrome',
          }
        );
        emitVectorPrimitives(writer.model, vec, LAYERS.SYMBOLS.name, originX, sheetHeightMm, options.colorMode);
      } else {
        const vec = svgToVectorPrimitives(sym.svgContent, {
          x: comp.x * sx,
          y: comp.y * sy,
          width: compW,
          height: compH,
          symbolWidth: sym.width,
          symbolHeight: sym.height,
          rotation: comp.rotation,
          foreground,
          monochrome: options.colorMode === 'monochrome',
        });
        emitVectorPrimitives(writer.model, vec, LAYERS.SYMBOLS.name, originX, sheetHeightMm, options.colorMode);
      }
    }

    // Pin Labels
    const scaledSym = s === 1 ? sym : {...sym, width: sym.width * s, height: sym.height * s};
    for (const pin of sym.pins) {
      const pinPos = computePinLabelPosition(comp, sym, pin, s);
      if (!pinPos.visible) continue;
      const pt = rotatedLocalPoint({x: pinPos.x, y: pinPos.y}, scaledSym, comp.rotation);
      writer.model.addText(
        mapX(comp.x + pt.x),
        mapY(comp.y + pt.y),
        Math.max(1.2, pinPos.fontSize * sy * 0.78),
        comp.pins[pin.id]?.customLabel ?? pin.name,
        {layer: LAYERS.TEXTS.name},
        {
          rotationDeg: -pinPos.rotation,
          hAlign: pinPos.anchor === 'middle' ? 'center' : pinPos.anchor === 'end' ? 'right' : 'left',
        }
      );
    }

    // Terminal function labels / Interruption / BMK / Function / Tech texts
    if (!hideLabels || comp.showLabels) {
      for (const item of terminalFunctionLabels(comp, sym, s)) {
        const pos = item.position;
        if (!pos.visible) continue;
        const pt = rotatedLocalPoint(pos, scaledSym, comp.rotation);
        emitMultilineLabel(
          writer,
          mapX(comp.x + pt.x),
          mapY(comp.y + pt.y),
          Math.max(1.4, pos.fontSize * sy * 0.8),
          wrapLabelText(item.text, pos.fontSize, pos.maxWidth),
          pos.anchor,
          -pos.rotation,
          LAYERS.TEXTS.name
        );
      }
    }

    const arrowPos = interruptionLabelPosition(project, comp, sym);
    if (isInterruptionSymbol(sym) && arrowPos) {
      const pt = rotatedLocalPoint(arrowPos, sym, comp.rotation);
      writer.model.addText(
        mapX(comp.x + pt.x),
        mapY(comp.y + pt.y),
        Math.max(1.6, (comp.functionTextPosition?.fontSize ?? 8.5) * sy * 0.8),
        comp.functionText || comp.bmk,
        {layer: LAYERS.TEXTS.name},
        {
          hAlign: arrowPos.anchor === 'middle' ? 'center' : arrowPos.anchor === 'end' ? 'right' : 'left',
        }
      );
    } else if (isTerminal && (!hideLabels || comp.showLabels) && terminalDesignation(comp, sym)) {
      const termNum = terminalDesignation(comp, sym);
      const anchor = rotatedLocalPoint({x: sym.width + 2, y: sym.height / 2 + 3}, sym, comp.rotation);
      writer.model.addText(
        mapX(comp.x + anchor.x),
        mapY(comp.y + anchor.y),
        Math.max(1.4, (comp.pinLabelFontSize ?? 7.5) * sy * 0.8),
        termNum,
        {layer: LAYERS.TEXTS.name}
      );
    }

    if (!hideLabels || comp.showLabels) {
      const drawCompLabel = (
        text: string | undefined,
        pos: ReturnType<typeof computeBmkPosition>,
        colorHex?: string
      ) => {
        if (!text || !pos.visible) return;
        const a = (comp.rotation * Math.PI) / 180;
        const dx = pos.x - sym.width / 2;
        const dy = pos.y - sym.height / 2;
        const px = comp.x + sym.width / 2 + dx * Math.cos(a) - dy * Math.sin(a);
        const py = comp.y + sym.height / 2 + dx * Math.sin(a) + dy * Math.cos(a);
        emitMultilineLabel(
          writer,
          mapX(px),
          mapY(py),
          Math.max(1.5, pos.fontSize * sy * 0.8),
          wrapLabelText(text, pos.fontSize, pos.maxWidth),
          pos.anchor,
          -pos.rotation,
          LAYERS.TEXTS.name,
          options.colorMode === 'color' ? colorHex : undefined
        );
      };

      if (!isConnection && (!isTerminal || !comp.bmk.startsWith('comp_'))) {
        drawCompLabel(componentBmkText(comp, sym), computeBmkPosition(comp, sym, s), '#b45309');
      }
      if (!isConnection && !isTerminal) {
        drawCompLabel(comp.functionText, computeFunctionTextPosition(comp, sym));
        const tech = comp.deviceTag
          ? comp.deviceTag + (comp.technicalCharacteristics ? ' · ' + comp.technicalCharacteristics : '')
          : comp.technicalCharacteristics || '';
        drawCompLabel(tech, computeTechnicalDataPosition(comp, sym), '#15803d');
      }
      drawCompLabel(comp.additionalText, computeAdditionalTextPosition(comp, sym));
    }
  }

  // 7. Cable Definitions
  for (const cable of page.cables ?? []) {
    const vec = drawingPrimitivesToVectorPrimitives(cableDrawing(cable, page, project), {
      sx,
      sy,
      monochrome: options.colorMode === 'monochrome',
    });
    emitVectorPrimitives(writer.model, vec, LAYERS.CABLES.name, originX, sheetHeightMm, options.colorMode);
  }

  // 8. Free Texts
  for (const txt of page.texts ?? []) {
    const hAlign =
      txt.align === 'center' || txt.align === 'middle'
        ? 'center'
        : txt.align === 'right' || txt.align === 'end'
          ? 'right'
          : 'left';
    emitMultilineLabel(
      writer,
      mapX(txt.x),
      mapY(txt.y),
      Math.max(1.5, (txt.fontSize ?? 11) * sy * 0.8),
      txt.text,
      hAlign === 'center' ? 'middle' : hAlign === 'right' ? 'end' : 'start',
      -(txt.rotation ?? 0),
      LAYERS.TEXTS.name,
      options.colorMode === 'color' ? txt.fontColor : undefined
    );
  }

  // 9. Native Imported Graphics (if present)
  if (page.importedDrawing?.graphics?.length) {
    const vec = drawingPrimitivesToVectorPrimitives(page.importedDrawing.graphics, {
      sx,
      sy,
      monochrome: options.colorMode === 'monochrome',
    });
    emitVectorPrimitives(writer.model, vec, LAYERS.UNDERLAY.name, originX, sheetHeightMm, options.colorMode);
  }

  return {widthMm: sheetWidthMm, heightMm: sheetHeightMm};
}

function buildComponentAttribs(comp: PlacedComponent, x: number, y: number) {
  const attribs = [
    {tag: 'BMK', value: comp.bmk || '', x, y, invisible: true, layer: LAYERS.TEXTS.name},
    ...(comp.functionText
      ? [{tag: 'FUNKTION', value: comp.functionText, x, y, invisible: true, layer: LAYERS.TEXTS.name}]
      : []),
    ...(comp.articleNumber
      ? [{tag: 'ARTIKELNR', value: comp.articleNumber, x, y, invisible: true, layer: LAYERS.TEXTS.name}]
      : []),
    ...(comp.manufacturer
      ? [{tag: 'HERSTELLER', value: comp.manufacturer, x, y, invisible: true, layer: LAYERS.TEXTS.name}]
      : []),
  ];
  return attribs.filter(a => a.value.trim().length > 0);
}

function emitMultilineLabel(
  writer: DxfWriter,
  x: number,
  y: number,
  height: number,
  text: string,
  anchor: 'start' | 'middle' | 'end' | undefined,
  rotationDeg: number,
  layer: string,
  colorHex?: string
) {
  const hAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    if (!line.trim()) return;
    writer.model.addText(
      x,
      y - idx * height * 1.35,
      height,
      line,
      {layer, colorHex},
      {rotationDeg, hAlign}
    );
  });
}

function renderCabinetIntoDxf(
  writer: DxfWriter,
  layout: CabinetLayout,
  colorMode: 'color' | 'monochrome',
  originX = 0
): {widthMm: number; heightMm: number} {
  registerStandardLayers(writer);
  const w = Number.isFinite(layout.widthMm) && layout.widthMm >= 50 ? layout.widthMm : 600;
  const h = Number.isFinite(layout.heightMm) && layout.heightMm >= 50 ? layout.heightMm : 800;
  const m = Number.isFinite(layout.marginMm) && layout.marginMm >= 0 ? layout.marginMm : 10;

  const rect = (x: number, y: number, rw: number, rh: number, layer: string, linetype?: DxfLinetype, colorHex?: string) => {
    writer.model.addPolyline(
      [
        {x: originX + x, y: h - y},
        {x: originX + x + rw, y: h - y},
        {x: originX + x + rw, y: h - (y + rh)},
        {x: originX + x, y: h - (y + rh)},
      ],
      true,
      {layer, linetype, colorHex: colorMode === 'color' ? colorHex : undefined}
    );
  };

  // Mounting plate outer & usable margin boundary (1:1 mm)
  rect(0, 0, w, h, LAYERS.CAB_PLATE.name, 'CONTINUOUS', '#334155');
  if (m > 0 && w > 2 * m && h > 2 * m) {
    rect(m, m, w - 2 * m, h - 2 * m, LAYERS.CAB_PLATE.name, 'DASHED', '#64748b');
  }

  // Cabinet title above mounting plate
  writer.model.addText(
    originX,
    h + 8,
    6,
    `${layout.name} (${w} x ${h} mm, 1:1)`,
    {layer: LAYERS.TEXTS.name}
  );

  // Sections
  for (const sec of layout.sections ?? []) {
    rect(sec.x, sec.y, sec.widthMm, sec.heightMm, LAYERS.CAB_PLATE.name, 'DASHED', '#64748b');
    writer.model.addText(originX + sec.x + 4, h - (sec.y + 10), 4.5, sec.label, {
      layer: LAYERS.TEXTS.name,
    });
  }

  // Rails, Ducts, Devices
  for (const item of layout.items) {
    const b = cabinetBounds(item);
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width <= 0 || b.height <= 0) continue;
    const layer =
      item.kind === 'rail'
        ? LAYERS.CAB_RAILS.name
        : item.kind === 'duct'
          ? LAYERS.CAB_DUCTS.name
          : LAYERS.CAB_DEVICES.name;
    const color =
      item.kind === 'rail' ? '#0284c7' : item.kind === 'duct' ? '#94a3b8' : '#1d4ed8';
    rect(b.x, b.y, b.width, b.height, layer, 'CONTINUOUS', color);

    if (item.kind === 'rail') {
      writer.model.addLine(originX + b.x, h - (b.y + b.height / 2), originX + b.x + b.width, h - (b.y + b.height / 2), {
        layer,
        linetype: 'DASHDOT',
      });
    }

    if (item.label) {
      writer.model.addText(
        originX + b.x + b.width / 2,
        h - (b.y + b.height / 2),
        Math.max(2.2, Math.min(4.5, b.height * 0.25)),
        item.label,
        {layer: LAYERS.TEXTS.name},
        {hAlign: 'center', vAlign: 'middle'}
      );
    }
  }

  return {widthMm: w, heightMm: h};
}

export function exportPageToDxf(
  project: Project,
  page: Page,
  options: Partial<DxfExportOptions> = {}
): string {
  const prepared = structuredClone(project);
  prepareProjectPresentation(prepared);
  const resolvedPage = prepared.pages.find(p => p.id === page.id) ?? page;
  const fullOpts: DxfExportOptions = {
    paperFormat: options.paperFormat ?? 'a3',
    colorMode: options.colorMode ?? 'color',
    pageRange: 'current',
    currentPageId: resolvedPage.id,
    includePlotFrame: options.includePlotFrame ?? true,
    includeUnderlay: options.includeUnderlay ?? true,
    useBlocks: options.useBlocks ?? true,
    floorPlanScaleMode: options.floorPlanScaleMode ?? 'sheet',
    multiPageMode: 'single_modelspace',
  };
  const writer = new DxfWriter(fullOpts.colorMode === 'monochrome');
  renderPageIntoDxf(writer, prepared, resolvedPage, fullOpts, 0);
  return writer.toDxfString();
}

export function exportCabinetToDxf(
  layout: CabinetLayout,
  colorMode: 'color' | 'monochrome' = 'color'
): string {
  const writer = new DxfWriter(colorMode === 'monochrome');
  renderCabinetIntoDxf(writer, layout, colorMode, 0);
  return writer.toDxfString();
}

export async function exportProjectToDxf(
  project: Project,
  options: DxfExportOptions
): Promise<DxfExportResult> {
  const prepared = structuredClone(project);
  prepareProjectPresentation(prepared);

  let pages: Page[] = [];
  if (options.pageRange === 'all') {
    pages = prepared.pages;
  } else if (options.pageRange === 'current') {
    const found = prepared.pages.find(p => p.id === options.currentPageId);
    if (found) pages = [found];
  } else if (options.pageRange === 'selected') {
    const set = new Set(options.selectedPageIds ?? []);
    pages = prepared.pages.filter(p => set.has(p.id));
  }

  const cabinetSet = new Set(options.includeCabinetIds ?? []);
  const cabinets = (prepared.cabinetLayouts ?? []).filter(c => cabinetSet.has(c.id));

  if (!pages.length && !cabinets.length) {
    throw new Error('Keine Seiten oder Schaltschrank-Layouts zum Export ausgewählt.');
  }

  const baseName = sanitizeDxfName(prepared.name || 'Schematico', 'Schematico');
  const encoder = new TextEncoder();

  // Single-modelspace mode OR single item -> direct .dxf download
  const singleOutput =
    options.multiPageMode === 'single_modelspace' || pages.length + cabinets.length === 1;

  if (singleOutput) {
    const writer = new DxfWriter(options.colorMode === 'monochrome');
    let cursorX = 0;
    const gap = options.sheetSpacingMm ?? (options.paperFormat === 'a3' ? 40 : 30);

    for (const page of pages) {
      const dims = renderPageIntoDxf(writer, prepared, page, options, cursorX);
      cursorX += dims.widthMm + gap;
    }
    for (const cab of cabinets) {
      const dims = renderCabinetIntoDxf(writer, cab, options.colorMode, cursorX);
      cursorX += dims.widthMm + gap;
    }

    const dxf = writer.toDxfString();
    const filename =
      pages.length === 1 && !cabinets.length
        ? `${baseName}_Blatt_${sanitizeDxfName(pages[0].pageNumber || '1', '1')}.dxf`
        : !pages.length && cabinets.length === 1
          ? `${baseName}_${sanitizeDxfName(cabinets[0].name, 'Schaltschrank')}.dxf`
          : `${baseName}_CAD.dxf`;

    return {
      filename,
      mime: 'application/dxf',
      bytes: encoder.encode(dxf),
      files: [{name: filename, dxf}],
      summary: {pages: pages.length, cabinets: cabinets.length, entities: writer.entityCount},
    };
  }

  // Multi-file ZIP archive (one DXF per sheet / cabinet)
  const zip = new JSZip();
  const files: {name: string; dxf: string}[] = [];
  let totalEntities = 0;
  const usedNames = new Set<string>();
  const uniqueFileName = (raw: string) => {
    let candidate = raw;
    let idx = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = raw.replace(/\.dxf$/i, `_${idx++}.dxf`);
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const writer = new DxfWriter(options.colorMode === 'monochrome');
    renderPageIntoDxf(writer, prepared, page, options, 0);
    const dxf = writer.toDxfString();
    totalEntities += writer.entityCount;
    const struct = [page.higherLevel, page.location].filter(Boolean).join('');
    const fileName = uniqueFileName(
      `${String(i + 1).padStart(2, '0')}_${sanitizeDxfName(struct || 'Blatt', 'Blatt')}_${sanitizeDxfName(page.pageNumber || String(i + 1), '1')}_${sanitizeDxfName(page.title || 'Plan', 'Plan')}.dxf`
    );
    files.push({name: fileName, dxf});
    zip.file(fileName, dxf);
  }

  for (const cab of cabinets) {
    const writer = new DxfWriter(options.colorMode === 'monochrome');
    renderCabinetIntoDxf(writer, cab, options.colorMode, 0);
    const dxf = writer.toDxfString();
    totalEntities += writer.entityCount;
    const fileName = uniqueFileName(`Schaltschrank_${sanitizeDxfName(cab.name, 'Layout')}.dxf`);
    files.push({name: fileName, dxf});
    zip.file(fileName, dxf);
  }

  const zipBytes = await zip.generateAsync({type: 'uint8array'});
  return {
    filename: `${baseName}_DXF_Export.zip`,
    mime: 'application/zip',
    bytes: zipBytes,
    files,
    summary: {pages: pages.length, cabinets: cabinets.length, entities: totalEntities},
  };
}
