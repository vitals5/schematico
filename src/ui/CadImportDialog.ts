import type {CadUnderlayData, Page, Project} from '../model/types';
import {
  buildCadUnderlay,
  createPageFromCadImport,
  parseCadDrawingDxf,
  type ParsedCadDrawing,
} from '../model/CadDrawingImport';
import {cadUnderlayToSvg} from '../export/VectorScene';
import {openCadConverter} from './CadConverter';
import {escapeSvg as esc} from '../model/ImportedDrawing';
import {tr} from '../i18n';
import {bindArticleModalKeys, focusArticleModal} from './ArticleModal';

export interface CadImportDialogCallbacks {
  onCreatePage: (page: Page) => void;
  onAttachUnderlayToCurrentPage: (underlay: CadUnderlayData) => void;
}

export class CadImportDialog {
  private modal?: HTMLDivElement;
  private parsed: ParsedCadDrawing | null = null;
  private enabledLayers = new Set<string>();
  private abortController?: AbortController;

  constructor(
    private project: Project,
    private activePage: Page | undefined,
    private callbacks: CadImportDialogCallbacks
  ) {}

  show(initialFile?: File) {
    document.getElementById('cadImportDialog')?.remove();
    const root = (this.modal = document.createElement('div'));
    root.id = 'cadImportDialog';
    root.className = 'modal-backdrop';
    root.style.cssText =
      'position:fixed;inset:0;z-index:4300;display:flex;align-items:center;justify-content:center;background:#000a;padding:12px';

    const defaultPageNum = String(this.project.pages.length + 1);

    root.innerHTML = `
      <section role="dialog" aria-modal="true" style="width:min(1120px,100%);max-height:94vh;display:flex;flex-direction:column;background:#111b27;color:#e2edf8;border:1px solid #2b4259;border-radius:10px;overflow:hidden">
        <header style="display:flex;align-items:center;justify-content:space-between;padding:13px 18px;background:#162333;border-bottom:1px solid #263b50">
          <div>
            <h2 style="margin:0;font-size:17px">📥 ${esc(tr('CAD-Import (DXF / DWG)', 'CAD Import (DXF / DWG)'))}</h2>
            <small style="color:#8da8c4">${esc(tr('Importiert Architektur-Grundrisse, Bestandspläne oder mechanische Konturen verlustfrei als Vektor-Layer', 'Imports architectural floor plans, schematics, or mechanical outlines as lossless vector layers'))}</small>
          </div>
          <button type="button" class="btn-close" id="btnCadImpClose" aria-label="${esc(tr('Schließen', 'Close'))}">✕</button>
        </header>

        <div style="display:grid;grid-template-columns:minmax(320px,380px) minmax(0,1fr);gap:16px;padding:16px 18px;overflow:auto;min-height:0;flex:1">
          <!-- Left Controls -->
          <div style="display:flex;flex-direction:column;gap:12px">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-primary" id="btnCadChooseDxf" style="flex:1">📄 ${esc(tr('DXF öffnen…', 'Open DXF…'))}</button>
              <button type="button" class="btn" id="btnCadChooseDwg" style="flex:1">🧱 ${esc(tr('DWG öffnen (Konverter)…', 'Open DWG (Converter)…'))}</button>
              <input type="file" id="cadImpFileInput" accept=".dxf,application/dxf" hidden>
            </div>

            <div id="cadImpFileMeta" style="font-size:11px;padding:8px 10px;border-radius:6px;background:#0c141d;border:1px solid #22354a;color:#9ab5cf">
              ${esc(tr('Noch keine CAD-Datei geladen. Unterstützt ASCII-DXF direkt und DWG über den lokalen Konverter.', 'No CAD file loaded yet. Supports ASCII DXF directly and DWG via the local converter.'))}
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
              <label style="display:flex;flex-direction:column;gap:4px">
                <span>${esc(tr('Import-Modus', 'Import Mode'))}</span>
                <select class="form-input" id="cadImpMode">
                  <option value="floorplan">${esc(tr('Installationsplan / Grundriss (neue Seite + Wand-Erkennung)', 'Floor Plan / Installation (new page + wall extraction)'))}</option>
                  <option value="underlay">${esc(tr('Vektor-Hintergrund auf neuer Schaltplan-Seite', 'Vector Underlay on new schematic page'))}</option>
                  ${this.activePage ? `<option value="attach_current">${esc(tr('Als Vektor-Hintergrund auf aktueller Seite einfügen', 'Attach as vector underlay to current page'))}</option>` : ''}
                  <option value="editable">${esc(tr('Bearbeitbare Texte & Kästen + Hintergrund (neue Seite)', 'Editable texts & boxes + underlay (new page)'))}</option>
                </select>
              </label>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Zeichnungseinheit', 'Drawing Unit'))}</span>
                  <select class="form-input" id="cadImpUnit">
                    <option value="auto" selected>${esc(tr('Automatisch ($INSUNITS)', 'Auto ($INSUNITS)'))}</option>
                    <option value="1">Millimeter (mm)</option>
                    <option value="10">Zentimeter (cm)</option>
                    <option value="1000">Meter (m)</option>
                    <option value="25.4">Zoll (in)</option>
                  </select>
                </label>
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Deckkraft', 'Opacity'))} (<span id="cadImpOpacityVal">80%</span>)</span>
                  <input type="range" id="cadImpOpacity" min="15" max="100" value="80">
                </label>
              </div>

              <label id="cadImpWallsWrap" style="display:flex;align-items:center;gap:8px">
                <input type="checkbox" id="chkCadExtractWalls" checked>
                <span>${esc(tr('Parallele Wandlinien als magnetische Wände extrahieren', 'Extract parallel wall lines as magnetic walls'))}</span>
              </label>

              <div id="cadImpPageMeta" style="display:grid;grid-template-columns:80px 1fr;gap:8px">
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Blatt-Nr.', 'Sheet'))}</span>
                  <input class="form-input" id="cadImpPageNum" value="${esc(defaultPageNum)}">
                </label>
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Seitentitel', 'Page Title'))}</span>
                  <input class="form-input" id="cadImpTitle" value="${esc(tr('CAD-Import', 'CAD Import'))}">
                </label>
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Anlage =', 'Plant ='))}</span>
                  <input class="form-input" id="cadImpPlant" value="=H1">
                </label>
                <label style="display:flex;flex-direction:column;gap:4px">
                  <span>${esc(tr('Ort +', 'Location +'))}</span>
                  <input class="form-input" id="cadImpLocation" value="+EG">
                </label>
              </div>
            </div>

            <!-- Layer Filter List -->
            <div style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:140px">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
                <strong>${esc(tr('CAD-Layer auswählen', 'Select CAD Layers'))}</strong>
                <div style="display:flex;gap:4px">
                  <button type="button" class="btn btn-xs" id="btnCadLayersAll">${esc(tr('Alle', 'All'))}</button>
                  <button type="button" class="btn btn-xs" id="btnCadLayersNone">${esc(tr('Keine', 'None'))}</button>
                  <button type="button" class="btn btn-xs" id="btnCadLayersArch" title="${esc(tr('Blendet Bemaßung/Schraffur/Hilfslayer aus', 'Hides dimension/hatch/helper layers'))}">${esc(tr('Nur Geometrie', 'Geometry only'))}</button>
                </div>
              </div>
              <div id="cadImpLayerList" style="flex:1;min-height:120px;max-height:220px;overflow:auto;background:#0c141d;border:1px solid #22354a;border-radius:6px;padding:6px;font-size:11px;display:flex;flex-direction:column;gap:4px">
                <span style="color:#6c88a4">${esc(tr('Layer erscheinen nach dem Laden einer Datei.', 'Layers appear after loading a file.'))}</span>
              </div>
            </div>
          </div>

          <!-- Right Preview -->
          <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
              <strong>${esc(tr('Vektor-Vorschau', 'Vector Preview'))}</strong>
              <span id="cadImpStats" style="color:#8da8c4"></span>
            </div>
            <div id="cadImpPreview" style="flex:1;min-height:400px;background:#0b121c;border:1px solid #263b50;border-radius:8px;display:flex;align-items:center;justify-content:center;overflow:hidden">
              <span style="color:#647f9a;font-size:13px">${esc(tr('Vorschau nach Dateiauswahl', 'Preview will appear after selecting a file'))}</span>
            </div>
            <div id="cadImpDiag" style="font-size:11px;color:#fcd34d;white-space:pre-wrap"></div>
            <div id="cadImpError" role="alert" style="font-size:12px;color:#fca5a5;white-space:pre-wrap"></div>
          </div>
        </div>

        <footer style="display:flex;justify-content:flex-end;gap:10px;padding:12px 18px;background:#162333;border-top:1px solid #263b50">
          <button type="button" class="btn" id="btnCadImpCancel">${esc(tr('Abbrechen', 'Cancel'))}</button>
          <button type="button" class="btn btn-primary eng-primary" id="btnCadImpApply" disabled>✓ ${esc(tr('Importieren', 'Import'))}</button>
        </footer>
      </section>
    `;

    document.body.append(root);
    bindArticleModalKeys(root, () => this.close());
    this.bindEvents(root);
    focusArticleModal(root);

    if (initialFile) {
      void this.loadDxfFile(initialFile, initialFile.name.toLowerCase().endsWith('.dwg') ? 'dwg' : 'dxf');
    }
  }

  private bindEvents(root: HTMLElement) {
    root.querySelector('#btnCadImpClose')?.addEventListener('click', () => this.close());
    root.querySelector('#btnCadImpCancel')?.addEventListener('click', () => this.close());

    const fileInput = root.querySelector<HTMLInputElement>('#cadImpFileInput')!;
    root.querySelector('#btnCadChooseDxf')?.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      fileInput.value = '';
      if (f) void this.loadDxfFile(f, 'dxf');
    });

    root.querySelector('#btnCadChooseDwg')?.addEventListener('click', () => {
      this.abortController?.abort();
      this.abortController = new AbortController();
      const errEl = root.querySelector<HTMLElement>('#cadImpError')!;
      const metaEl = root.querySelector<HTMLElement>('#cadImpFileMeta')!;
      errEl.textContent = '';
      metaEl.textContent = tr(
        'DWG im Konverter-Fenster auswählen und konvertierte DXF zurücksenden…',
        'Choose the DWG in the converter popup and send the converted DXF back…'
      );
      openCadConverter(this.abortController.signal)
        .then(res => this.loadDxfFile(res.dxf, 'dwg', res.original.name))
        .catch(e => {
          const msg = e instanceof Error ? e.message : String(e);
          if (msg === 'cadCancelled') return;
          errEl.textContent =
            msg === 'cadPopupBlocked'
              ? tr('Pop-up für den CAD-Konverter wurde blockiert. Bitte Pop-ups erlauben oder eine DXF direkt wählen.', 'CAD converter popup was blocked. Please allow popups or choose a DXF directly.')
              : msg;
        });
    });

    const modeSel = root.querySelector<HTMLSelectElement>('#cadImpMode')!;
    const syncMode = () => {
      const m = modeSel.value;
      const wallsWrap = root.querySelector<HTMLElement>('#cadImpWallsWrap');
      const pageMeta = root.querySelector<HTMLElement>('#cadImpPageMeta');
      if (wallsWrap) wallsWrap.style.display = m === 'floorplan' ? 'flex' : 'none';
      if (pageMeta) pageMeta.style.display = m === 'attach_current' ? 'none' : 'grid';
    };
    modeSel.addEventListener('change', syncMode);
    syncMode();

    const opacitySlider = root.querySelector<HTMLInputElement>('#cadImpOpacity')!;
    opacitySlider.addEventListener('input', () => {
      const valEl = root.querySelector<HTMLElement>('#cadImpOpacityVal');
      if (valEl) valEl.textContent = `${opacitySlider.value}%`;
      this.refreshPreview();
    });

    root.querySelector('#cadImpUnit')?.addEventListener('change', () => this.refreshPreview());

    root.querySelector('#btnCadLayersAll')?.addEventListener('click', () => {
      if (!this.parsed) return;
      this.enabledLayers = new Set(this.parsed.layers.map(l => l.name));
      this.renderLayerList();
      this.refreshPreview();
    });

    root.querySelector('#btnCadLayersNone')?.addEventListener('click', () => {
      this.enabledLayers.clear();
      this.renderLayerList();
      this.refreshPreview();
    });

    root.querySelector('#btnCadLayersArch')?.addEventListener('click', () => {
      if (!this.parsed) return;
      this.enabledLayers = new Set(
        this.parsed.layers
          .filter(l => !/dim|bema|hatch|schraff|defpoint|text|beschrift|grid|raster/i.test(l.name))
          .map(l => l.name)
      );
      if (!this.enabledLayers.size) {
        this.enabledLayers = new Set(this.parsed.layers.map(l => l.name));
      }
      this.renderLayerList();
      this.refreshPreview();
    });

    root.querySelector('#btnCadImpApply')?.addEventListener('click', () => this.applyImport());
  }

  private async loadDxfFile(file: File, format: 'dxf' | 'dwg', displayName?: string) {
    const root = this.modal;
    if (!root) return;
    const errEl = root.querySelector<HTMLElement>('#cadImpError')!;
    errEl.textContent = '';

    try {
      const text = await file.text();
      const parsed = parseCadDrawingDxf(text, displayName || file.name, format);
      this.parsed = parsed;
      this.enabledLayers = new Set(parsed.layers.filter(l => l.visible).map(l => l.name));
      if (!this.enabledLayers.size) {
        this.enabledLayers = new Set(parsed.layers.map(l => l.name));
      }

      const titleInp = root.querySelector<HTMLInputElement>('#cadImpTitle');
      if (titleInp) titleInp.value = parsed.sourceName.replace(/\.(dxf|dwg)$/i, '');

      const metaEl = root.querySelector<HTMLElement>('#cadImpFileMeta')!;
      metaEl.innerHTML = `
        <strong style="color:#6ee7b7">✓ ${esc(parsed.sourceName)}</strong> (${parsed.sourceFormat.toUpperCase()})<br>
        ${esc(tr('Abmessungen:', 'Dimensions:'))} ${(parsed.boundsMm.width / 1000).toFixed(2)} × ${(parsed.boundsMm.height / 1000).toFixed(2)} m · ${esc(tr('Einheit:', 'Unit:'))} ${esc(parsed.unit)} · ${parsed.layers.length} Layer · ${parsed.graphics.length} Elemente
      `;

      const diagEl = root.querySelector<HTMLElement>('#cadImpDiag')!;
      diagEl.textContent = parsed.diagnostics.length ? `ℹ ${parsed.diagnostics.join('\nℹ ')}` : '';

      this.renderLayerList();
      this.refreshPreview();
      const applyBtn = root.querySelector<HTMLButtonElement>('#btnCadImpApply');
      if (applyBtn) applyBtn.disabled = false;
    } catch (e) {
      this.parsed = null;
      errEl.textContent = e instanceof Error ? e.message : String(e);
    }
  }

  private renderLayerList() {
    const root = this.modal;
    if (!root || !this.parsed) return;
    const list = root.querySelector<HTMLElement>('#cadImpLayerList')!;
    list.innerHTML = this.parsed.layers
      .map(l => {
        const checked = this.enabledLayers.has(l.name);
        return `
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="checkbox" data-cad-layer="${esc(l.name)}" ${checked ? 'checked' : ''}>
            <span style="width:10px;height:10px;border-radius:50%;background:${esc(l.color)};flex-shrink:0;border:1px solid #ffffff30"></span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</span>
            <span style="color:#7e9ab5">${l.entityCount}</span>
          </label>
        `;
      })
      .join('');

    list.querySelectorAll<HTMLInputElement>('[data-cad-layer]').forEach(chk => {
      chk.addEventListener('change', () => {
        const name = chk.dataset.cadLayer!;
        if (chk.checked) this.enabledLayers.add(name);
        else this.enabledLayers.delete(name);
        this.refreshPreview();
      });
    });
  }

  private getUnitOverride(): number | undefined {
    const val = this.modal?.querySelector<HTMLSelectElement>('#cadImpUnit')?.value;
    if (!val || val === 'auto') return undefined;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }

  private refreshPreview() {
    const root = this.modal;
    if (!root || !this.parsed) return;
    const previewEl = root.querySelector<HTMLElement>('#cadImpPreview')!;
    const statsEl = root.querySelector<HTMLElement>('#cadImpStats')!;
    const errEl = root.querySelector<HTMLElement>('#cadImpError')!;
    errEl.textContent = '';

    if (!this.enabledLayers.size) {
      previewEl.innerHTML = `<span style="color:#fca5a5">${esc(tr('Bitte mindestens einen Layer aktivieren.', 'Please enable at least one layer.'))}</span>`;
      statsEl.textContent = '0 Elemente';
      return;
    }

    try {
      const opacity = Number(root.querySelector<HTMLInputElement>('#cadImpOpacity')?.value || 80) / 100;
      const {underlay} = buildCadUnderlay(this.parsed, {
        targetWidth: 1188,
        targetHeight: 840,
        enabledLayers: this.enabledLayers,
        mmPerUnitOverride: this.getUnitOverride(),
        opacity,
      });
      statsEl.textContent = `${underlay.layers.length} Layer · ${underlay.graphics.length} Elemente`;
      previewEl.innerHTML = `
        <svg viewBox="0 0 1188 840" width="100%" height="100%" style="background:#131b26">
          <rect x="0" y="0" width="1188" height="840" fill="none" stroke="#2d445d" stroke-width="2" />
          ${cadUnderlayToSvg(underlay)}
        </svg>
      `;
    } catch (e) {
      errEl.textContent = e instanceof Error ? e.message : String(e);
    }
  }

  private applyImport() {
    const root = this.modal;
    if (!root || !this.parsed) return;
    const errEl = root.querySelector<HTMLElement>('#cadImpError')!;
    errEl.textContent = '';

    try {
      const mode = root.querySelector<HTMLSelectElement>('#cadImpMode')!.value;
      const opacity = Number(root.querySelector<HTMLInputElement>('#cadImpOpacity')?.value || 80) / 100;
      const mmPerUnitOverride = this.getUnitOverride();

      if (mode === 'attach_current' && this.activePage) {
        const {underlay} = buildCadUnderlay(this.parsed, {
          targetWidth: this.activePage.plotFrame.width,
          targetHeight: this.activePage.plotFrame.height,
          enabledLayers: this.enabledLayers,
          mmPerUnitOverride,
          opacity,
        });
        this.callbacks.onAttachUnderlayToCurrentPage(underlay);
        this.close();
        return;
      }

      const page = createPageFromCadImport(this.parsed, {
        mode: mode === 'editable' ? 'editable' : mode === 'underlay' ? 'underlay' : 'floorplan',
        pageNumber: root.querySelector<HTMLInputElement>('#cadImpPageNum')?.value || String(this.project.pages.length + 1),
        title: root.querySelector<HTMLInputElement>('#cadImpTitle')?.value || this.parsed.sourceName,
        higherLevel: root.querySelector<HTMLInputElement>('#cadImpPlant')?.value || '=H1',
        location: root.querySelector<HTMLInputElement>('#cadImpLocation')?.value || '+EG',
        projectTitle: this.project.name || 'Schematico',
        author: this.project.author || '',
        company: this.project.company || '',
        enabledLayers: this.enabledLayers,
        mmPerUnitOverride,
        extractWalls: root.querySelector<HTMLInputElement>('#chkCadExtractWalls')?.checked ?? true,
        opacity,
      });

      this.callbacks.onCreatePage(page);
      this.close();
    } catch (e) {
      errEl.textContent = e instanceof Error ? e.message : String(e);
    }
  }

  private close() {
    this.abortController?.abort();
    this.modal?.remove();
  }
}
