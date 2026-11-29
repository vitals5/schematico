const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCadExportStore, sanitizeBaseName } = require('./cad-export.cjs');

assert.equal(sanitizeBaseName('../evil/sheet 1.dxf'), 'sheet_1.dxf');
assert.equal(sanitizeBaseName('plan'), 'plan.dxf');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schematico-cad-test-'));
try {
  const settingsPath = path.join(tmpDir, 'cad-export-settings.json');
  const store = createCadExportStore(settingsPath);

  // Create a mock converter script (Linux/macOS executable shell script) simulating ODA File Converter CLI
  if (process.platform !== 'win32') {
    const mockOda = path.join(tmpDir, 'ODAFileConverter');
    fs.writeFileSync(
      mockOda,
      `#!/bin/sh
IN_DIR="$1"
OUT_DIR="$2"
for f in "$IN_DIR"/*.dxf; do
  base=$(basename "$f" .dxf)
  printf 'AC1032MOCKDWGBINARYDATA0123456789' > "$OUT_DIR/$base.dwg"
done
`,
      { mode: 0o755 }
    );

    const status = store.setConverterPath(mockOda);
    assert.equal(status.available, true);
    assert.equal(status.kind, 'oda');
    assert.equal(status.configured, true);

    const res = store.convertDxfToDwg({
      files: [{ name: '01_Einspeisung.dxf', dxf: '0\r\nEOF\r\n' }],
      targetVersion: 'ACAD2018',
    });
    assert.equal(res.files.length, 1);
    assert.equal(res.files[0].name, '01_Einspeisung.dwg');
    assert.equal(Buffer.from(res.files[0].bytes).subarray(0, 6).toString('ascii'), 'AC1032');
  }

  // Rejects non-existent converter path
  assert.throws(() => store.setConverterPath(path.join(tmpDir, 'missing-bin')), /existiert nicht/);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('✓ electron/cad-export.test.cjs: DWG converter store, path sanitization, and ODA bridge verified');
