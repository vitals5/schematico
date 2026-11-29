import JSZip from 'jszip';
import type {Project} from '../model/types';
import {exportProjectToDxf, type DxfExportOptions} from '../export/DxfExporter';
import {escapeSvg as esc} from '../model/ImportedDrawing';
import {tr} from '../i18n';
import {finishEngineeringDialog} from './EngineeringDialog';
import {bindArticleModalKeys, focusArticleModal} from './ArticleModal';

interface ElectronCadStatus {
  available: boolean;
  converterPath: string;
  kind: 'oda' | 'dxf2dwg' | 'none';
  configured: boolean;
}

export class CadExportDialog {
  private project: Project;
  private modalOverlay?: HTMLDivElement;
  private dwgStatus: ElectronCadStatus | null = null;

  constructor(
    project: Project,
    private activePageId: string
  ) {
    this.project = structuredClone(project);
  }

  async show() {
    if (document.getElementById('cadExportDialog')) return;
    const api = (window as any).electronAPI;
    if (api?.cadExport?.getStatus) {
      try {
        this.dwgStatus = await api.cadExport.getStatus();
      } catch {
        this.dwgStatus = null;
      }
    }

    const root = (this.modalOverlay = document.createElement('div'));
    root.id = 'cadExportDialog';
    root.className = 'modal-backdrop';
    root.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#000a';

    const cabinets = this.project.cabinetLayouts ?? [];
    const hasFloorPlan = this.project.pages.some(p => Boolean(p.floorPlan));
    const isDesktop = Boolean(api?.cadExport);

    root.innerHTML = `
      <section role="dialog" aria-modal="true" style="width:min(860px,calc(100vw - 24px));max-height:92vh;display:flex;flex-direction:column;background:#111b27;color:#e2edf8;border:1px solid #2b4259;border-radius:10px;overflow:hidden">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:#162333;border-bottom:1px solid #263b50">
          <div>
            <h2 style="margin:0;font-size:17px">📐 ${esc(tr('CAD-Export (DXF / DWG)', 'CAD Export (DXF / DWG)'))}</h2>
            <small style="color:#8da8c4">${esc(tr('Normgerechter ASCII-DXF R2000 Export für AutoCAD, BricsCAD, QCAD & LibreCAD', 'Standard ASCII DXF R2000 export for AutoCAD, BricsCAD, QCAD & LibreCAD'))}</small>
          </div>
          <button type="button" class="btn-close" id="btnCadExpClose" aria-label="${esc(tr('Schließen', 'Close'))}">✕</button>
        </div>

        <div style="padding:16px 18px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px">
          <!-- Column 1: Scope & Format -->
          <div style="display:flex;flex-direction:column;gap:12px">
            <fieldset style="border:1px solid #263b50;border-radius:8px;padding:12px;margin:0">
              <legend style="padding:0 6px;font-size:12px;color:#8ec1f5;font-weight:600">${esc(tr('Ausgabedatei & Format', 'Output Format'))}</legend>
              <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
                <label style="display:flex;align-items:center;gap:8px">
                  <input type="radio" name="cadExpFormat" value="dxf" checked>
                  <span><strong>DXF (R2000 / AC1015)</strong> · ${esc(tr('Nativ, 100 % offline', 'Native, 100% offline'))}</span>
                </label>
                <label style="display:flex;align-items:center;gap:8px;opacity:${isDesktop ? '1' : '0.65'}">
                  <input type="radio" name="cadExpFormat" value="dwg" ${isDesktop && this.dwgStatus?.available ? '' : 'disabled'}>
                  <span><strong>DWG (Binär)</strong> · ${isDesktop ? esc(tr('Über lokalen Desktop-Konverter', 'Via local desktop converter')) : esc(tr('Nur in der Desktop-App verfügbar', 'Desktop app only'))}</span>
                </label>

                ${isDesktop ? `
                  <div style="margin-top:4px;padding:8px 10px;border-radius:6px;background:#0d1620;border:1px solid #23374c;font-size:11px">
                    <div id="cadDwgConverterStatus" style="margin-bottom:6px;color:${this.dwgStatus?.available ? '#6ee7b7' : '#fcd34d'}">
                      ${this.dwgStatus?.available
                        ? `✓ ${esc(this.dwgStatus.kind === 'oda' ? 'ODA File Converter' : 'dxf2dwg')}: ${esc(this.dwgStatus.converterPath)}`
                        : `⚠ ${esc(tr('Kein lokaler DWG-Konverter (ODA File Converter / dxf2dwg) konfiguriert.', 'No local DWG converter (ODA File Converter / dxf2dwg) configured.'))}`}
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                      <button type="button" class="btn btn-xs" id="btnPickDwgConverter">${esc(tr('Konverter wählen…', 'Choose converter…'))}</button>
                      <label style="display:flex;align-items:center;gap:6px">
                        <span>${esc(tr('DWG-Version:', 'DWG Version:'))}</span>
                        <select class="form-input" id="cadDwgVersion" style="width:auto;padding:2px 6px;font-size:11px">
                          <option value="ACAD2018" selected>AutoCAD 2018 (R2018)</option>
                          <option value="ACAD2013">AutoCAD 2013 (R2013)</option>
                          <option value="ACAD2010">AutoCAD 2010 (R2010)</option>
                          <option value="ACAD2000">AutoCAD 2000 (R2000)</option>
                        </select>
                      </label>
                    </div>
                  </div>
                ` : `
                  <small style="color:#88a4bf;line-height:1.4">
                    ${esc(tr(
                      'Hinweis: ASCII-DXF (R2000) wird direkt und verlustfrei von AutoCAD, BricsCAD, QCAD und LibreCAD geöffnet. Für binären .dwg-Export steht in der Desktop-App die ODA-File-Converter-Anbindung bereit.',
                      'Note: ASCII DXF (R2000) opens directly in AutoCAD, BricsCAD, QCAD, and LibreCAD. Binary .dwg export is available in the desktop app via ODA File Converter.'
                    ))}
                  </small>
                `}

                <label style="display:flex;flex-direction:column;gap:4px;margin-top:4px">
                  <span>${esc(tr('Mehrseiten-Ablage', 'Multi-page layout'))}</span>
                  <select class="form-input" id="cadMultiPageMode">
                    <option value="zip" selected>${esc(tr('ZIP-Archiv (1 CAD-Datei je Blatt)', 'ZIP archive (1 CAD file per sheet)'))}</option>
                    <option value="single_modelspace">${esc(tr('Alle Blätter nebeneinander in 1 Datei (ModelSpace)', 'All sheets side by side in 1 file (ModelSpace)'))}</option>
                  </select>
                </label>
              </div>
            </fieldset>

            <fieldset style="border:1px solid #263b50;border-radius:8px;padding:12px;margin:0">
              <legend style="padding:0 6px;font-size:12px;color:#8ec1f5;font-weight:600">${esc(tr('Zeichnungsoptionen', 'Drawing Options'))}</legend>
              <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                <label style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span>${esc(tr('Blattformat (Stromlaufpläne)', 'Sheet format (Schematics)'))}</span>
                  <select class="form-input" id="cadPaperFormat" style="width:170px">
                    <option value="a3" selected>DIN A3 (420 × 297 mm)</option>
                    <option value="a4">DIN A4 (297 × 210 mm)</option>
                  </select>
                </label>
                <label style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span>${esc(tr('Farbmodus', 'Color mode'))}</span>
                  <select class="form-input" id="cadColorMode" style="width:170px">
                    <option value="color" selected>${esc(tr('Farbig (Potentialfarben)', 'Color (Potential colors)'))}</option>
                    <option value="monochrome">${esc(tr('Monochrom (ACI 7)', 'Monochrome (ACI 7)'))}</option>
                  </select>
                </label>
                ${hasFloorPlan ? `
                  <label style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <span>${esc(tr('Grundriss-Maßstab', 'Floor plan scale'))}</span>
                    <select class="form-input" id="cadFloorScaleMode" style="width:170px">
                      <option value="real_1_1" selected>${esc(tr('1:1 Bau-Millimeter', '1:1 real millimeters'))}</option>
                      <option value="sheet">${esc(tr('Blattmaßstab (A3/A4)', 'Sheet scale (A3/A4)'))}</option>
                    </select>
                  </label>
                ` : ''}
                <label style="display:flex;align-items:center;gap:8px">
                  <input type="checkbox" id="chkCadPlotFrame" checked>
                  <span>${esc(tr('Normblatt & Schriftfeld exportieren', 'Export plot frame & title block'))}</span>
                </label>
                <label style="display:flex;align-items:center;gap:8px">
                  <input type="checkbox" id="chkCadUseBlocks" checked>
                  <span>${esc(tr('Symbole als CAD-Blöcke (BLOCK/INSERT + BMK-Attribute)', 'Export symbols as CAD blocks (BLOCK/INSERT + BMK attribs)'))}</span>
                </label>
                <label style="display:flex;align-items:center;gap:8px">
                  <input type="checkbox" id="chkCadUnderlay" checked>
                  <span>${esc(tr('Importierte CAD-Hintergrundlayer mitexportieren', 'Include imported CAD underlay layers'))}</span>
                </label>
              </div>
            </fieldset>
          </div>

          <!-- Column 2: Pages & Cabinets Selection -->
          <div style="display:flex;flex-direction:column;gap:12px">
            <fieldset style="border:1px solid #263b50;border-radius:8px;padding:12px;margin:0">
              <legend style="padding:0 6px;font-size:12px;color:#8ec1f5;font-weight:600">${esc(tr('Seitenauswahl', 'Page Selection'))}</legend>
              <div style="display:flex;gap:12px;font-size:12px;margin-bottom:8px;flex-wrap:wrap">
                <label><input type="radio" name="cadPageRange" value="all" checked> ${esc(tr('Alle Seiten', 'All pages'))} (${this.project.pages.length})</label>
                <label><input type="radio" name="cadPageRange" value="current"> ${esc(tr('Aktuelle Seite', 'Current page'))}</label>
                <label><input type="radio" name="cadPageRange" value="selected"> ${esc(tr('Einzelauswahl', 'Custom selection'))}</label>
              </div>
              <div id="cadPageCheckList" style="max-height:190px;overflow:auto;display:flex;flex-direction:column;gap:4px;padding:6px;background:#0c141d;border-radius:6px;border:1px solid #1e3144;font-size:11px">
                ${this.project.pages.map(p => `
                  <label style="display:flex;align-items:center;gap:6px">
                    <input type="checkbox" data-cad-page="${esc(p.id)}" checked>
                    <span class="font-mono" style="color:#60a5fa">${esc(p.pageNumber)}</span>
                    <span>${esc(p.higherLevel)}${esc(p.location)} · ${esc(p.title)}</span>
                  </label>
                `).join('')}
              </div>
            </fieldset>

            ${cabinets.length ? `
              <fieldset style="border:1px solid #263b50;border-radius:8px;padding:12px;margin:0">
                <legend style="padding:0 6px;font-size:12px;color:#8ec1f5;font-weight:600">${esc(tr('2D-Schaltschrankaufbau (1:1 mm)', '2D Cabinet Layouts (1:1 mm)'))}</legend>
                <div style="display:flex;flex-direction:column;gap:5px;font-size:12px">
                  ${cabinets.map(c => `
                    <label style="display:flex;align-items:center;gap:8px">
                      <input type="checkbox" data-cad-cabinet="${esc(c.id)}" checked>
                      <span><strong>${esc(c.name)}</strong> <small style="color:#8da8c4">(${c.widthMm} × ${c.heightMm} mm · ${c.items.length} Elemente)</small></span>
                    </label>
                  `).join('')}
                </div>
              </fieldset>
            ` : ''}
          </div>
        </div>

        <div style="padding:0 18px 8px">
          <div id="cadExpStatus" role="status" style="font-size:12px;color:#93c5fd;min-height:18px"></div>
          <div id="cadExpError" role="alert" style="font-size:12px;color:#fca5a5;white-space:pre-wrap"></div>
        </div>

        <footer style="display:flex;justify-content:flex-end;gap:10px;padding:12px 18px;background:#162333;border-top:1px solid #263b50">
          <button type="button" class="btn" id="btnCadExpCancel">${esc(tr('Abbrechen', 'Cancel'))}</button>
          <button type="button" class="btn btn-primary eng-primary" id="btnCadExpRun">📐 ${esc(tr('CAD exportieren', 'Export CAD'))}</button>
        </footer>
      </section>
    `;

    document.body.append(root);
    bindArticleModalKeys(root, () => this.close());
    root.querySelector('#btnCadExpClose')?.addEventListener('click', () => this.close());
    root.querySelector('#btnCadExpCancel')?.addEventListener('click', () => this.close());
    root.querySelector('#btnCadExpRun')?.addEventListener('click', () => void this.runExport());

    root.querySelector('#btnPickDwgConverter')?.addEventListener('click', async () => {
      if (!api?.cadExport?.chooseConverter) return;
      try {
        const nextStatus = await api.cadExport.chooseConverter();
        if (nextStatus) {
          this.dwgStatus = nextStatus;
          const dwgRadio = root.querySelector<HTMLInputElement>('input[name="cadExpFormat"][value="dwg"]');
          if (dwgRadio) dwgRadio.disabled = !nextStatus.available;
          const statusEl = root.querySelector<HTMLElement>('#cadDwgConverterStatus');
          if (statusEl) {
            statusEl.style.color = nextStatus.available ? '#6ee7b7' : '#fcd34d';
            statusEl.textContent = nextStatus.available
              ? `✓ ${nextStatus.kind === 'oda' ? 'ODA File Converter' : 'dxf2dwg'}: ${nextStatus.converterPath}`
              : `⚠ ${tr('Kein gültiger Konverter ausgewählt.', 'No valid converter selected.')}`;
          }
        }
      } catch (e) {
        const errEl = root.querySelector<HTMLElement>('#cadExpError');
        if (errEl) errEl.textContent = e instanceof Error ? e.message : String(e);
      }
    });

    const syncPageChecklist = () => {
      const range = root.querySelector<HTMLInputElement>('input[name="cadPageRange"]:checked')?.value;
      const list = root.querySelector<HTMLElement>('#cadPageCheckList');
      if (list) list.style.opacity = range === 'selected' ? '1' : '0.55';
    };
    root.querySelectorAll('input[name="cadPageRange"]').forEach(el => el.addEventListener('change', syncPageChecklist));
    syncPageChecklist();

    finishEngineeringDialog(root, {
      kind: 'wiring',
      description: tr('DXF/DWG-Export mit strukturierten Layern und Blöcken', 'DXF/DWG export with structured layers and blocks'),
      wide: true,
      closeSelector: '#btnCadExpCancel',
    });
    focusArticleModal(root);
  }

  private readOptions(): DxfExportOptions {
    const root = this.modalOverlay!;
    const checked = (id: string) => root.querySelector<HTMLInputElement>(`#${id}`)?.checked ?? false;
    const range = (root.querySelector<HTMLInputElement>('input[name="cadPageRange"]:checked')?.value || 'all') as
      | 'all'
      | 'current'
      | 'selected';

    return {
      paperFormat: (root.querySelector<HTMLSelectElement>('#cadPaperFormat')?.value as 'a3' | 'a4') || 'a3',
      colorMode: (root.querySelector<HTMLSelectElement>('#cadColorMode')?.value as 'color' | 'monochrome') || 'color',
      pageRange: range,
      currentPageId: this.activePageId,
      selectedPageIds: [...root.querySelectorAll<HTMLInputElement>('[data-cad-page]:checked')].map(
        c => c.dataset.cadPage!
      ),
      includePlotFrame: checked('chkCadPlotFrame'),
      includeUnderlay: checked('chkCadUnderlay'),
      useBlocks: checked('chkCadUseBlocks'),
      floorPlanScaleMode:
        (root.querySelector<HTMLSelectElement>('#cadFloorScaleMode')?.value as 'sheet' | 'real_1_1') || 'real_1_1',
      multiPageMode:
        (root.querySelector<HTMLSelectElement>('#cadMultiPageMode')?.value as 'zip' | 'single_modelspace') || 'zip',
      includeCabinetIds: [...root.querySelectorAll<HTMLInputElement>('[data-cad-cabinet]:checked')].map(
        c => c.dataset.cadCabinet!
      ),
    };
  }

  private async runExport() {
    const root = this.modalOverlay;
    if (!root) return;
    const btn = root.querySelector<HTMLButtonElement>('#btnCadExpRun')!;
    const status = root.querySelector<HTMLElement>('#cadExpStatus')!;
    const errEl = root.querySelector<HTMLElement>('#cadExpError')!;
    btn.disabled = true;
    errEl.textContent = '';
    status.textContent = tr('Erzeuge CAD-Zeichnungen…', 'Generating CAD drawings…');

    try {
      const options = this.readOptions();
      const format = root.querySelector<HTMLInputElement>('input[name="cadExpFormat"]:checked')?.value || 'dxf';
      const result = await exportProjectToDxf(this.project, options);

      if (format === 'dwg') {
        const api = (window as any).electronAPI;
        if (!api?.cadExport?.convertDxfToDwg) {
          throw new Error(tr('DWG-Export ist nur in der Desktop-App verfügbar.', 'DWG export is only available in the desktop app.'));
        }
        status.textContent = tr('Konvertiere DXF → DWG über lokalen Konverter…', 'Converting DXF → DWG via local converter…');
        const targetVersion = root.querySelector<HTMLSelectElement>('#cadDwgVersion')?.value || 'ACAD2018';
        const converted = await api.cadExport.convertDxfToDwg({files: result.files, targetVersion});
        const dwgFiles: {name: string; bytes: number[]}[] = converted.files;
        if (dwgFiles.length === 1) {
          this.triggerDownload(new Uint8Array(dwgFiles[0].bytes), dwgFiles[0].name, 'application/acad');
        } else {
          const zip = new JSZip();
          for (const f of dwgFiles) zip.file(f.name, new Uint8Array(f.bytes));
          const zipBytes = await zip.generateAsync({type: 'uint8array'});
          this.triggerDownload(zipBytes, result.filename.replace(/_DXF_Export\.zip$/i, '_DWG_Export.zip'), 'application/zip');
        }
        status.textContent = `✓ ${dwgFiles.length} DWG-Datei(en) exportiert (${result.summary.entities} Objekte).`;
      } else {
        this.triggerDownload(result.bytes, result.filename, result.mime);
        status.textContent = `✓ ${result.filename} exportiert (${result.summary.pages} Seiten, ${result.summary.cabinets} Schaltschränke, ${result.summary.entities} Objekte).`;
      }
    } catch (e) {
      status.textContent = '';
      errEl.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      btn.disabled = false;
    }
  }

  private triggerDownload(bytes: Uint8Array, filename: string, mime: string) {
    const blob = new Blob([new Uint8Array(bytes)], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  private close() {
    this.modalOverlay?.remove();
  }
}
