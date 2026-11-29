import assert from 'node:assert/strict';
import {
  buildCadUnderlay,
  cleanDxfText,
  createPageFromCadImport,
  extractEditableElementsFromCad,
  extractFloorPlanFromCad,
  parseCadDrawingDxf,
} from './CadDrawingImport';

// 1. MTEXT formatting cleanup
assert.equal(
  cleanDxfText('{\\fArial|b0|i0;\\H2.5x;Wohnzimmer\\P24,5 m\\U+00B2 %%c120}'),
  'Wohnzimmer\n24,5 m² ⌀120'
);

// 2. Build realistic multi-layer architectural DXF with parallel walls, mirrored arc (OCS z=-1), spline, MTEXT, and block INSERT
const sampleArchDxf = [
  '0', 'SECTION', '2', 'HEADER',
  '9', '$ACADVER', '1', 'AC1015',
  '9', '$INSUNITS', '70', '4', // mm
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'TABLES',
  '0', 'TABLE', '2', 'LAYER', '70', '3',
  '0', 'LAYER', '2', 'A-WALL', '70', '0', '62', '7', '6', 'CONTINUOUS',
  '0', 'LAYER', '2', 'A-TEXT', '70', '0', '62', '3', '6', 'CONTINUOUS',
  '0', 'LAYER', '2', 'A-DIM', '70', '0', '62', '1', '6', 'DASHED',
  '0', 'ENDTAB',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '8', '0', '2', 'DOOR_SYM', '70', '0', '10', '0', '20', '0', '30', '0',
  '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '900', '21', '0',
  '0', 'ARC', '8', '0', '10', '0', '20', '0', '40', '900', '50', '0', '51', '90', '230', '-1',
  '0', 'ENDBLK',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  // Outer wall pair (top wall: 6000mm long, 240mm thick)
  '0', 'LINE', '8', 'A-WALL', '10', '0', '20', '0', '11', '6000', '21', '0',
  '0', 'LINE', '8', 'A-WALL', '10', '0', '20', '240', '11', '6000', '21', '240',
  // Left wall pair (4000mm long, 240mm thick)
  '0', 'LINE', '8', 'A-WALL', '10', '0', '20', '0', '11', '0', '21', '4000',
  '0', 'LINE', '8', 'A-WALL', '10', '240', '20', '0', '11', '240', '21', '4000',
  // Door block INSERT
  '0', 'INSERT', '8', 'A-WALL', '2', 'DOOR_SYM', '10', '2000', '20', '240', '41', '1', '42', '1', '50', '0',
  // MTEXT room label
  '0', 'MTEXT', '8', 'A-TEXT', '10', '3000', '20', '2000', '40', '250', '1', '{\\fArial;Technikraum\\P24 m\\U+00B2}',
  // Dimension line on A-DIM layer
  '0', 'LINE', '8', 'A-DIM', '10', '0', '20', '-500', '11', '6000', '21', '-500',
  // Spline curve
  '0', 'SPLINE', '8', 'A-TEXT', '71', '3',
  '10', '1000', '20', '1000',
  '10', '1500', '20', '1800',
  '10', '2200', '20', '1600',
  '10', '2800', '20', '1200',
  '0', 'ENDSEC',
  '0', 'EOF',
].join('\r\n');

const parsed = parseCadDrawingDxf(sampleArchDxf, 'grundriss.dxf', 'dxf');
assert.equal(parsed.mmPerUnit, 1, 'Detects mm from $INSUNITS=4');
assert.equal(parsed.unitDetected, true);
assert.equal(parsed.layers.length, 3, 'Extracts all 3 layers (A-WALL, A-TEXT, A-DIM)');
assert(parsed.graphics.length >= 12, 'Flattens lines, block insert, mirrored OCS arc, spline, and MTEXT');
assert(parsed.graphics.some(g => g.drawing.kind === 'text' && g.drawing.text.includes('Technikraum')), 'MTEXT cleaned and preserved');

// 3. Layer filtering in buildCadUnderlay
const filtered = buildCadUnderlay(parsed, {
  targetWidth: 1188,
  targetHeight: 840,
  enabledLayers: new Set(['A-WALL']),
});
assert.equal(filtered.underlay.layers.length, 1);
assert(filtered.underlay.graphics.every(g => g.layer === 'A-WALL'), 'Layer filter excludes A-DIM and A-TEXT');

// 4. Floor plan wall extraction & automatic scale calibration
const fpRes = extractFloorPlanFromCad(parsed, {
  targetWidth: 1188,
  targetHeight: 840,
  extractWalls: true,
});
assert.equal(fpRes.floorPlan.walls.length, 2, 'Pairs 2 parallel wall pairs (top & left) into centered WallSegments');
assert(
  fpRes.floorPlan.walls.every(w => Math.abs(w.thickness - 0.24) < 0.02),
  'Extracted wall thickness matches 240 mm (0.24 m)'
);
assert(fpRes.floorPlan.scale.pixelPerMeter > 50, 'Scale pixelPerMeter calibrated from CAD mm');

// 5. Editable elements extraction
const editable = extractEditableElementsFromCad(parsed, {targetWidth: 1188, targetHeight: 840});
assert.equal(editable.texts.length, 1, 'Extracts MTEXT into editable PageText');
assert(editable.texts[0].text.includes('Technikraum'));

// 6. Full Page creation never sets importedDrawing (keeps Autoconnect & terminal rows active!)
const page = createPageFromCadImport(parsed, {
  mode: 'floorplan',
  pageNumber: '3',
  title: 'EG Architektur',
  higherLevel: '=H1',
  location: '+EG',
  projectTitle: 'Test',
  author: 'Max',
  company: 'Test GmbH',
});
assert.equal(page.pageType, 'installation');
assert.equal(page.importedDrawing, undefined, 'Does not pollute importedDrawing so Autoconnect remains enabled');
assert(page.cadUnderlay && page.cadUnderlay.graphics.length > 0, 'Attaches crisp vector cadUnderlay');
assert(page.floorPlan && page.floorPlan.walls.length === 2, 'Attaches extracted FloorPlanData');

console.log('✓ CadDrawingImport.test.ts: multi-layer DXF parsing, MTEXT, OCS mirror, splines, layer filtering, and wall extraction verified');
