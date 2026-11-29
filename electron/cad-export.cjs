// electron/cad-export.cjs
// Optional desktop bridge for binary DWG export via an externally installed
// ODA File Converter or LibreDWG dxf2dwg CLI. Keeps GPL/proprietary converters
// strictly out of Schematico's MIT module graph.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ALLOWED_VERSIONS = new Set(['ACAD2000', 'ACAD2004', 'ACAD2007', 'ACAD2010', 'ACAD2013', 'ACAD2018']);

function sanitizeBaseName(name) {
  const base = path.basename(String(name || 'drawing.dxf')).replace(/[^A-Za-z0-9._-]/g, '_');
  return base.toLowerCase().endsWith('.dxf') ? base : `${base}.dxf`;
}

function detectSystemConverter() {
  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    for (const root of [pf, pf86]) {
      const odaDir = path.join(root, 'ODA');
      if (fs.existsSync(odaDir)) {
        try {
          for (const entry of fs.readdirSync(odaDir)) {
            candidates.push(path.join(odaDir, entry, 'ODAFileConverter.exe'));
          }
        } catch {}
      }
    }
    candidates.push('ODAFileConverter.exe', 'dxf2dwg.exe');
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/ODAFileConverter.app/Contents/MacOS/ODAFileConverter',
      '/usr/local/bin/ODAFileConverter',
      '/opt/homebrew/bin/dxf2dwg',
      '/usr/local/bin/dxf2dwg'
    );
  } else {
    candidates.push(
      '/usr/bin/ODAFileConverter',
      '/usr/local/bin/ODAFileConverter',
      '/usr/bin/dxf2dwg',
      '/usr/local/bin/dxf2dwg'
    );
  }

  for (const bin of candidates) {
    if (path.isAbsolute(bin) && fs.existsSync(bin)) {
      return {
        path: bin,
        kind: /dxf2dwg/i.test(path.basename(bin)) ? 'dxf2dwg' : 'oda',
      };
    }
  }
  return null;
}

function createCadExportStore(settingsFile) {
  const readConfig = () => {
    try {
      if (!fs.existsSync(settingsFile)) return {};
      return JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {};
    } catch {
      return {};
    }
  };

  const writeConfig = (cfg) => {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(cfg, null, 2), 'utf8');
  };

  const getStatus = () => {
    const cfg = readConfig();
    if (cfg.converterPath && fs.existsSync(cfg.converterPath)) {
      return {
        available: true,
        converterPath: cfg.converterPath,
        kind: /dxf2dwg/i.test(path.basename(cfg.converterPath)) ? 'dxf2dwg' : 'oda',
        configured: true,
      };
    }
    const auto = detectSystemConverter();
    if (auto) {
      return {
        available: true,
        converterPath: auto.path,
        kind: auto.kind,
        configured: false,
      };
    }
    return {
      available: false,
      converterPath: cfg.converterPath || '',
      kind: 'none',
      configured: Boolean(cfg.converterPath),
    };
  };

  const setConverterPath = (converterPath) => {
    const clean = String(converterPath || '').trim();
    if (!clean) {
      writeConfig({});
      return getStatus();
    }
    if (!fs.existsSync(clean)) {
      throw new Error('Die ausgewählte Konverter-Datei existiert nicht.');
    }
    writeConfig({ converterPath: clean });
    return getStatus();
  };

  const convertDxfToDwg = ({ files, targetVersion = 'ACAD2018' }) => {
    const status = getStatus();
    if (!status.available || !status.converterPath) {
      throw new Error(
        'Kein lokaler DWG-Konverter (ODA File Converter oder dxf2dwg) gefunden. Bitte Pfad in den Export-Einstellungen wählen.'
      );
    }
    if (!Array.isArray(files) || !files.length || files.length > 200) {
      throw new Error('Ungültige DXF-Dateiliste für die DWG-Konvertierung.');
    }
    const version = ALLOWED_VERSIONS.has(targetVersion) ? targetVersion : 'ACAD2018';
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schematico-dwg-'));
    const inDir = path.join(tmpRoot, 'in');
    const outDir = path.join(tmpRoot, 'out');
    fs.mkdirSync(inDir, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    try {
      const prepared = files.map((f, idx) => {
        const safe = sanitizeBaseName(f.name || `sheet_${idx + 1}.dxf`);
        const inPath = path.join(inDir, safe);
        fs.writeFileSync(inPath, String(f.dxf || ''), 'utf8');
        return {
          inName: safe,
          outName: safe.replace(/\.dxf$/i, '.dwg'),
          inPath,
          outPath: path.join(outDir, safe.replace(/\.dxf$/i, '.dwg')),
        };
      });

      if (status.kind === 'dxf2dwg') {
        const dxf2dwgVer = version === 'ACAD2000' ? 'r2000' : 'r2000';
        for (const item of prepared) {
          execFileSync(
            status.converterPath,
            ['--as', dxf2dwgVer, '-y', '-o', item.outPath, item.inPath],
            { timeout: 60000, stdio: 'pipe' }
          );
        }
      } else {
        // ODA File Converter CLI: <InputFolder> <OutputFolder> <Version> <OutputType> <Recurse> <Audit>
        execFileSync(
          status.converterPath,
          [inDir, outDir, version, 'DWG', '0', '1'],
          { timeout: 120000, stdio: 'pipe' }
        );
      }

      const results = [];
      for (const item of prepared) {
        if (!fs.existsSync(item.outPath)) {
          throw new Error(`DWG-Ausgabedatei wurde nicht erzeugt: ${item.outName}`);
        }
        const buf = fs.readFileSync(item.outPath);
        if (buf.length < 16 || !/^AC10\d\d/.test(buf.subarray(0, 6).toString('ascii'))) {
          throw new Error(`Ungültige DWG-Ausgabe für ${item.outName}`);
        }
        results.push({ name: item.outName, bytes: Array.from(buf) });
      }
      return { files: results, converterKind: status.kind, version };
    } finally {
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {}
    }
  };

  return { getStatus, setConverterPath, convertDxfToDwg };
}

module.exports = { createCadExportStore, detectSystemConverter, sanitizeBaseName };
