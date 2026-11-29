import assert from 'node:assert/strict';
import DxfParser from 'dxf-parser';
import JSZip from 'jszip';
import type {Project} from '../model/types';
import {exportCabinetToDxf, exportPageToDxf, exportProjectToDxf} from './DxfExporter';
import {encodeDxfText} from './DxfWriter';

// 1. Unicode / German umlaut & technical symbol escaping
assert.equal(encodeDxfText('Schütz 230V ±5% ⌀10mm 25°C'), 'Sch\\U+00FCtz 230V %%p5% %%c10mm 25%%dC');

// Build realistic test project with schematic page, floor plan page, and 2D cabinet layout
const project: Project = {
  id: 'dxf-test-proj',
  name: 'Testanlage CAD',
  description: 'DXF Export Test',
  standard: 'DIN EN 81346-2 / IEC 60617',
  version: '1.0',
  created: '2026-11-28',
  modified: '2026-11-28',
  author: 'Ing. Müller',
  company: 'Schematico Test GmbH',
  activePageId: 'p1',
  pages: [
    {
      id: 'p1',
      pageNumber: '1',
      pageType: 'schematic',
      title: 'Einspeisung & Motorabzweig',
      higherLevel: '=H1',
      location: '+S1',
      components: [
        {
          id: 'c1',
          symbolId: 'contactor_coil',
          x: 200,
          y: 200,
          rotation: 0,
          bmk: '-K1',
          functionText: 'Hauptschütz',
          articleNumber: '3RT2015-1BB41',
          manufacturer: 'Siemens',
          pins: {A1: {wireIds: ['w1']}, A2: {wireIds: []}},
        },
        {
          id: 'c2',
          symbolId: 'mcb_1p',
          x: 200,
          y: 100,
          rotation: 0,
          bmk: '-F1',
          functionText: 'Steuersicherung 6A',
          pins: {'1': {wireIds: []}, '2': {wireIds: ['w1']}},
        },
      ],
      wires: [
        {
          id: 'w1',
          from: {componentId: 'c2', pinId: '2'},
          to: {componentId: 'c1', pinId: 'A1'},
          potential: '24V DC',
          color: '#dc2626',
        },
      ],
      texts: [
        {
          id: 't1',
          text: 'Steuerspannung 24V DC',
          x: 320,
          y: 120,
          fontSize: 12,
        },
      ],
      boxes: [
        {
          id: 'b1',
          x: 160,
          y: 70,
          width: 140,
          height: 220,
          label: '+S1',
          lineStyle: 'dashed',
        },
      ],
      plotFrame: {
        type: 'DIN_A3_LANDSCAPE',
        width: 1000,
        height: 700,
        columns: 10,
        rows: ['A', 'B', 'C', 'D', 'E', 'F'],
        titleBlock: {
          projectTitle: 'Testanlage CAD',
          commission: 'K-2026-01',
          company: 'Schematico Test GmbH',
          author: 'Ing. Müller',
          date: '2026-11-28',
          revision: 'A',
          sheetNumber: '1',
          totalSheets: '2',
        },
      },
    },
    {
      id: 'p2',
      pageNumber: '2',
      pageType: 'installation',
      title: 'Grundriss Erdgeschoss',
      higherLevel: '=H1',
      location: '+EG',
      components: [],
      wires: [],
      floorPlan: {
        scale: {scaleRatio: 100, pixelPerMeter: 50},
        walls: [
          {id: 'wall1', start: {x: 100, y: 100}, end: {x: 500, y: 100}, thickness: 0.24, isExterior: true},
          {id: 'wall2', start: {x: 500, y: 100}, end: {x: 500, y: 400}, thickness: 0.24, isExterior: true},
        ],
        openings: [{id: 'op1', kind: 'door', center: {x: 250, y: 100}, width: 1.0, orientation: 'horizontal'}],
        rooms: [
          {
            id: 'r1',
            name: 'Technikraum',
            areaM2: 24.0,
            polygon: [
              {x: 100, y: 100},
              {x: 500, y: 100},
              {x: 500, y: 400},
              {x: 100, y: 400},
            ],
          },
        ],
      },
      plotFrame: {
        type: 'DIN_A3_LANDSCAPE',
        width: 1188,
        height: 840,
        columns: 10,
        rows: ['A', 'B', 'C', 'D', 'E', 'F'],
        titleBlock: {
          projectTitle: 'Testanlage CAD',
          commission: 'K-2026-01',
          company: 'Schematico Test GmbH',
          author: 'Ing. Müller',
          date: '2026-11-28',
          revision: 'A',
          sheetNumber: '2',
          totalSheets: '2',
        },
      },
    },
  ],
  cabinetLayouts: [
    {
      schemaVersion: 1,
      id: 'cab1',
      name: 'Hauptverteiler +S1',
      widthMm: 600,
      heightMm: 800,
      marginMm: 10,
      gridMm: 5,
      items: [
        {id: 'rail1', kind: 'rail', label: 'TS35-1', x: 30, y: 120, widthMm: 540, heightMm: 35, rotation: 0, clearanceMm: 0},
        {id: 'dev1', kind: 'device', label: '-K1', x: 60, y: 100, widthMm: 45, heightMm: 75, rotation: 0, clearanceMm: 0, railId: 'rail1'},
      ],
    },
  ],
};

const parser = new DxfParser();

// 2. Single schematic page DXF with blocks & attributes -> roundtrip parse via dxf-parser
const dxfPage1 = exportPageToDxf(project, project.pages[0], {
  paperFormat: 'a3',
  colorMode: 'color',
  includePlotFrame: true,
  useBlocks: true,
});
assert(dxfPage1.includes('AC1015'), 'DXF uses R2000 (AC1015) header');
assert(dxfPage1.includes('$INSUNITS\r\n70\r\n4'), 'DXF header declares millimeters ($INSUNITS=4)');
assert(dxfPage1.trim().endsWith('EOF'), 'DXF terminates with EOF');

const parsed1 = parser.parseSync(dxfPage1);
assert(parsed1 && parsed1.entities.length > 20, 'Exported schematic DXF parses cleanly with entities');
assert(parsed1.tables?.layer?.layers?.['SCHEMATICO_RAHMEN'], 'Plot frame layer present');
assert(parsed1.tables?.layer?.layers?.['SCHEMATICO_LEITUNGEN'], 'Wire layer present');
assert(parsed1.tables?.layer?.layers?.['SCHEMATICO_SCHALTZEICHEN'], 'Symbol layer present');
assert(parsed1.entities.some(e => e.type === 'INSERT'), 'Symbols exported as BLOCK/INSERT');
assert(Object.keys(parsed1.blocks ?? {}).some(b => b.startsWith('SYM_')), 'Symbol blocks defined in BLOCKS section');

// 3. Floor plan DXF in 1:1 architectural millimeters (8m wall = 8000mm!)
const dxfFloor = exportPageToDxf(project, project.pages[1], {
  paperFormat: 'a3',
  floorPlanScaleMode: 'real_1_1',
  includePlotFrame: false,
});
const parsedFloor = parser.parseSync(dxfFloor);
assert(parsedFloor && parsedFloor.entities.length > 0, 'Floor plan DXF parses cleanly');
assert(parsedFloor.entities.some(e => e.layer === 'SCHEMATICO_GRUNDRISS_WAENDE'), 'Wall layer emitted');
const extMax = parsedFloor.header?.$EXTMAX as {x: number; y: number} | undefined;
assert(extMax && extMax.x > 8000, '1:1 architectural floor plan uses true millimeter extents (>8000 mm)');

// 4. 2D Cabinet DXF (1:1 mm)
const dxfCab = exportCabinetToDxf(project.cabinetLayouts![0], 'color');
const parsedCab = parser.parseSync(dxfCab);
assert(parsedCab && parsedCab.entities.length >= 6, 'Cabinet DXF parses cleanly');
assert(parsedCab.entities.some(e => e.layer === 'SCHEMATICO_SCHALTSCHRANK_PLATTE'), 'Cabinet plate layer present');
assert(parsedCab.entities.some(e => e.layer === 'SCHEMATICO_SCHALTSCHRANK_HUTSCHIENEN'), 'DIN rail layer present');

// 5. Multi-page ZIP export + single-modelspace export
const zipRes = await exportProjectToDxf(project, {
  paperFormat: 'a3',
  colorMode: 'color',
  pageRange: 'all',
  includePlotFrame: true,
  includeUnderlay: true,
  useBlocks: true,
  floorPlanScaleMode: 'real_1_1',
  multiPageMode: 'zip',
  includeCabinetIds: ['cab1'],
});
assert(zipRes.filename.endsWith('.zip'), 'Multi-page ZIP mode outputs .zip');
assert.equal(zipRes.files.length, 3, 'ZIP contains 2 sheets + 1 cabinet layout');
const loadedZip = await JSZip.loadAsync(zipRes.bytes);
assert.equal(Object.keys(loadedZip.files).length, 3, 'ZIP archive unpacks all 3 DXF files');

const singleRes = await exportProjectToDxf(project, {
  paperFormat: 'a3',
  colorMode: 'monochrome',
  pageRange: 'all',
  includePlotFrame: true,
  includeUnderlay: true,
  useBlocks: false,
  floorPlanScaleMode: 'sheet',
  multiPageMode: 'single_modelspace',
  includeCabinetIds: ['cab1'],
});
assert(singleRes.filename.endsWith('.dxf'), 'Single-modelspace mode outputs .dxf');
const parsedSingle = parser.parseSync(singleRes.files[0].dxf);
assert(parsedSingle && parsedSingle.entities.length > 40, 'Combined multi-sheet ModelSpace DXF parses cleanly');

console.log('✓ DxfExporter.test.ts: DXF R2000 roundtrip, layers, blocks, 1:1 floor plan, 2D cabinet, and ZIP/ModelSpace export verified');
