import { escapeSvg } from '../model/ImportedDrawing';
import { t, tr } from '../i18n';

const paths:Record<string,string>={
  bolt:'m13 2-9 12h7l-1 8 10-12h-7z',
  open:'M3 7h6l2 2h10l-3 11H3z M3 7V4h6l2 3h8v2',
  save:'M4 3h13l4 4v14H3V3z M7 3v6h10V3 M7 21v-8h10v8',
  undo:'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 0 12',
  redo:'m15 5 5 5-5 5 M20 10h-10a6 6 0 0 0 0 12',
  select:'m5 3 14 10-7 1-3 7z',
  wire:'M4 4v8h16v8 M2 2h4v4H2z M18 18h4v4h-4z',
  add:'M12 4v16 M4 12h16',
  chevron:'m7 10 5 5 5-5',
  rotate:'M4 10a8 8 0 1 1 2 9 M4 4v6h6',
  cut:'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M8.12 8.12 20 20 M14.47 14.48 20 4 M8.12 15.88 12 12',
  copy:'M8 8h13v13H8z M16 8V3H3v13h5',
  paste:'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2 M9 2h6v4H9z',
  duplicate:'M9 9h11v11H9z M15 9V4H4v11h5',
  trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  fit:'M9 3H3v6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M8 8h8v8H8z',
  grid:'M4 4h16v16H4z M4 12h16 M12 4v16',
  pdf:'M6 2h8l4 4v6 M14 2v5h5 M6 11V2 M5 21v-6h3a2 2 0 0 1 0 4H5 M12 15v6h1a3 3 0 0 0 0-6z M18 21v-6h4 M18 18h3',
  left:'M3 4h18v16H3z M9 4v16',
  right:'M3 4h18v16H3z M15 4v16',
  wall:'M3 5h18v14H3z M3 12h18 M12 5v7 M7 12v7 M17 12v7',
  text:'M4 7V4h16v3 M12 4v16 M9 20h6',
  menu:'M4 6h16 M4 12h16 M4 18h16',
  sparkle:'m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z'
};
export const headerIcon=(name:string)=>`<svg class="header-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]??paths.add}"/></svg>`;
const opt=(id:string,label:string,key='',extra='')=>`<button type="button" class="menu-opt" id="${id}" ${extra}><span>${label}</span>${key?`<span class="opt-key">${key}</span>`:''}</button>`;
const heading=(text:string)=>`<div class="menu-section-label">${text}</div>`;
const separator='<div class="menu-sep" role="separator"></div>';
const menu=(id:string,label:string,content:string,classes='')=>`<div class="header-menu ${classes}" data-header-menu><button type="button" class="menu-trigger" id="${id}" aria-expanded="false" aria-controls="${id}Popup">${label}</button><div class="menu-dropdown" id="${id}Popup" aria-labelledby="${id}">${content}</div></div>`;
const tool=(id:string,label:string,icon:string,text='',classes='')=>`<button type="button" class="btn ${classes}" id="${id}" title="${label}" aria-label="${label}">${headerIcon(icon)}${text?`<span class="tool-label">${text}</span>`:''}</button>`;
const proxy=(id:string,label:string,key='')=>`<button type="button" class="menu-opt" data-header-command="${id}"><span>${label}</span>${key?`<span class="opt-key">${key}</span>`:''}</button>`;

export function renderAppHeader(projectName:string):string {
  return `<div class="app-chrome">
    <nav class="ecad-menubar" id="ecadMenubar" aria-label="${t('menu')}">
      <div class="brand-logo"><img class="brand-icon" src="${import.meta.env.BASE_URL}branding/icon-64.png" width="28" height="28" alt="" draggable="false" />Schematico</div>
      <button type="button" class="menu-trigger compact-menu-toggle" id="btnCompactMenu" aria-expanded="false" aria-controls="mainMenuList">${headerIcon('menu')} ${t('menu')}</button>
      <div class="main-menu-list" id="mainMenuList">
        ${menu('menuProjectTrigger',t('menuProject'),
          opt('menuNew',t('menuNew'))+opt('menuOpen',t('menuOpen'))+opt('menuRecentFiles',t('menuRecentFiles'))+opt('menuSave',t('menuSave'),t('keyCtrlS'))+opt('menuSaveAs',t('menuSaveAs'),t('keyCtrlShiftS'))+
          separator+opt('menuProjectSettings',t('menuProjectSettings'))+opt('menuProjectRevisions',t('projectRevisions'))+opt('menuSyncArticles',t('menuSyncArticles'))+opt('menuArticles',t('articlesManage'))+opt('menuDeviceNavigator',t('deviceNavigator'))+opt('menuImportCleanup',t('cleanupTitle'))+opt('menuCabinetLayout',t('cabinetTitle'))+opt('menuTerminalEditor',tr('Klemmeneditor…','Terminal editor…'))+opt('menuWiringWorkbench',t('wiringManage'))+opt('menuConnectionNavigator',t('connectionNavigator'))+opt('menuConnectorNavigator',t('connectorNavigator'))+opt('menuAutomationNavigator',t('automationNavigator'))+opt('menuPotentialDefinitions',t('potentialTitle'))+
          separator+opt('menuLoadDemo',t('menuLoadDemo'))+
          separator+heading(t('headingExport'))+opt('menuExportPdf',t('menuExportPdf'),t('keyCtrlP'))+opt('menuExportCad',tr('CAD-Export (DXF / DWG)…','CAD Export (DXF / DWG)…'))+opt('menuExportZw1',t('menuExportZw1'))+opt('menuExportXml',t('menuExportXml'))+opt('menuExportPageMacro',t('menuExportPageMacro'))+opt('menuExportFloorPlanPage',t('menuExportFloorPlanPage'))+
          separator+opt('menuSettings',t('menuSettings')),'menu-item')}
        ${menu('menuEditTrigger',t('menuEdit'),
          opt('menuUndo',t('menuUndo'),t('keyCtrlZ'))+opt('menuRedo',t('menuRedo'),t('keyCtrlY'))+separator+
          opt('menuCut',t('menuCut'),t('keyCtrlX'))+opt('menuCopy',t('menuCopy'),t('keyCtrlC'))+opt('menuPaste',t('menuPaste'),t('keyCtrlV'))+opt('menuDuplicate',t('menuDuplicate'),t('keyCtrlD'))+separator+
          opt('menuCleanupConnections',t('menuCleanupConnections'))+opt('menuRotate',t('menuRotate'),t('keyR'))+opt('menuDelete',t('menuDelete'),t('keyDel'))+separator+
          opt('menuGroup',t('menuGroup'),t('keyCtrlG'))+opt('menuUngroup',t('menuUngroup'),t('keyCtrlShiftG')),'menu-item')}
        ${menu('menuInsertTrigger',t('menuInsert'),
          opt('menuInsertSym',t('menuInsertSym'),t('keyIns'))+opt('menuInsertConnections',t('menuInsertConnections'))+opt('menuInsertTerminal',tr('Klemme / Klemmenreihe…','Terminal / terminal strip…'))+proxy('menuTerminalEditor',tr('Klemmeneditor…','Terminal editor…'))+opt('menuWire',t('menuWire'),t('keyD'))+opt('menuInsertText',t('menuInsertText'),'T')+opt('menuInsertCable',t('menuInsertCable'))+opt('menuInsertBox',t('menuInsertBox'))+opt('menuInsertImage',t('menuInsertImage'))+separator+
          heading(t('headingMacros'))+opt('menuInsertMacro',t('menuInsertMacro'))+opt('menuInsertPageMacro',t('menuInsertPageMacro'))+separator+
          heading(t('headingPages'))+opt('menuNewPage',t('menuNewPage'))+opt('menuNewCoverPage',t('menuNewCoverPage'))+opt('menuImportFloorPlan',t('menuImportFloorPlan'))+opt('menuImportCad',tr('CAD-Zeichnung importieren (DXF / DWG)…','Import CAD Drawing (DXF / DWG)…'))+opt('menuImportFloorPlanPage',t('menuImportFloorPlanPage'))+opt('menuDeletePage',t('menuDeletePage')),'menu-item')}
        ${menu('menuViewTrigger',t('menuView'),
          opt('menuFit',t('menuFit'),t('keyF'))+opt('menuZoom100',t('menuZoom100'))+opt('menuZoomIn',t('menuZoomIn'))+opt('menuZoomOut',t('menuZoomOut'))+separator+
          heading(t('headingGrid'))+opt('menuGridFull',t('menuGridFull'),'Alt+1')+opt('menuGridHalf',t('menuGridHalf'),'H / Alt+2')+opt('menuGridFine',t('menuGridFine'),'Alt+3')+opt('menuGridOff',t('menuGridOff'),'Alt+0')+separator+
          opt('menuToggleAutoconnect',t('menuToggleAutoconnect'),'', 'aria-pressed="true"')+opt('menuToggleConnectionPoints',tr('Anschlussmarkierungen anzeigen','Show connection point markers'),'', 'aria-pressed="true"')+separator+
          opt('menuToggleLeftPanel',t('menuToggleLeftPanel'))+opt('menuToggleRightPanel',t('menuToggleRightPanel'))+opt('menuToggleFloatingBar',t('menuToggleFloatingBar')),'menu-item')}
        ${menu('menuDataTrigger',t('menuData'),
          opt('menuPlausibility',t('menuPlausibility'))+opt('menuDimensioning',t('electricalDimensioning'))+opt('menuChangeImpact',tr('Änderungsfolgen','Change impact'))+opt('menuRecalcCrossRef',t('menuRecalcCrossRef'))+separator+
          opt('menuManufacturingReports',t('reportDesigner'))+opt('menuShowTerminals',t('menuShowTerminals'))+opt('menuShowBom',t('menuShowBom')),'menu-item')}
        ${menu('menuAiTrigger','AI & MCP',
          opt('menuToggleAiChat','AI Chat & MCP Konsole','Alt+A')+
          opt('menuAiSettings','KI-Anbieter & Modell (BYOK)...')+separator+
          opt('menuAiClear','Chatverlauf leeren'),'menu-item')}
        ${menu('menuHelpTrigger',t('menuHelp'),opt('menuShortcuts',t('menuShortcuts'))+opt('menuMobile',t('menuMobile'))+`<a class="menu-opt" href="${tr('./landing-de.html','./landing.html')}" target="_blank" rel="noopener"><span>${tr('Website &amp; Anleitungen','Website &amp; Guides')}</span></a>`+separator+opt('menuCheckUpdates',t('menuCheckUpdates'))+opt('menuAbout',t('menuAbout')),'menu-item')}
      </div>
      <div id="headerStatusBadgeContainer" class="header-status-badge-container"></div>
      <span id="headerProjectName" class="header-project-name" title="${escapeSvg(projectName)}">${escapeSvg(projectName)}</span>
    </nav>
    <header class="app-header" aria-label="${t('toolToggleLeft')}">
      <div class="toolbar" role="toolbar" aria-label="${t('toolSelect')}">
        <div class="toolbar-group panel-tools" role="group" aria-label="${t('tabPages')}">${tool('btnToggleLeftSidebar',t('toolToggleLeft'),'left')}</div>
        <div class="toolbar-group file-tools" role="group" aria-label="${t('menuProject')}">
          ${tool('btnOpenProject',t('toolOpenProject'),'open')}${tool('btnSaveJson',t('toolSave'),'save')}
        </div>
        <div class="toolbar-group history-tools" role="group" aria-label="${t('menuUndo')}">${tool('btnUndo',t('toolUndo'),'undo')}${tool('btnRedo',t('toolRedo'),'redo')}</div>
        <div class="toolbar-group draw-tools" role="group" aria-label="${t('toolWire')}">
          ${tool('btnToolSelect',t('toolSelect'),'select','','active')}${tool('btnToolWire',t('toolWire'),'wire',t('toolWireLabel'))}${tool('btnToolText',t('toolText'),'text',t('toolTextLabel'))}${tool('btnFloorPlanEdit',t('toolFloorPlan'),'wall',t('toolFloorPlanLabel'))}${tool('btnCabinetWorkspace',tr('Schaltschrank bearbeiten','Edit cabinet'),'grid',tr('Schaltschrank','Cabinet'))}
          <div class="insert-split">
            ${tool('btnOpenSymbolSelection',t('toolInsertSym'),'add',t('toolInsertSymLabel'),'btn-primary')}
            ${menu('btnMoreInsert',`${headerIcon('chevron')}<span class="sr-only">${t('toolMoreInsert')}</span>`,
              opt('btnOpenConnections',t('menuInsertConnections'))+proxy('menuInsertTerminal',tr('Klemme / Klemmenreihe…','Terminal / terminal strip…'))+proxy('menuTerminalEditor',tr('Klemmeneditor…','Terminal editor…'))+opt('btnInsertText',t('menuInsertText'))+opt('btnDeviceBox',t('menuInsertBox'))+opt('btnCableDefinition',t('menuInsertCable'))+opt('btnAddImage',t('menuInsertImage'))+separator+
              proxy('menuInsertMacro',t('menuInsertMacro'))+proxy('menuInsertPageMacro',t('menuInsertPageMacro')),'insert-menu')}
          </div>
        </div>
        <div class="toolbar-group selection-tools" role="group" aria-label="${t('menuEdit')}">
          ${tool('btnToolRotate',t('toolRotate'),'rotate')}${tool('btnToolCopy',t('toolCopy'),'copy')}${tool('btnToolPaste',t('toolPaste'),'paste')}${tool('btnToolDuplicate',t('toolDuplicate'),'duplicate')}${tool('btnToolDelete',t('toolDelete'),'trash')}
        </div>
        <div class="toolbar-group view-tools" role="group" aria-label="${t('menuView')}">
          ${tool('btnZoomFit',t('toolFit'),'fit')}
          ${menu('btnDrawingOptions',`${headerIcon('grid')}<span class="grid-label" id="headerGridLabel">${t('toolGrid')}</span>${headerIcon('chevron')}`,
            heading(t('headingGrid'))+proxy('menuGridFull',t('menuGridFull'),'Alt+1')+proxy('menuGridHalf',t('menuGridHalf'),'H / Alt+2')+proxy('menuGridFine',t('menuGridFine'),'Alt+3')+proxy('menuGridOff',t('menuGridOff'),'Alt+0')+separator+
            proxy('menuToggleAutoconnect',t('menuToggleAutoconnect'))+proxy('menuToggleConnectionPoints',tr('Anschlussmarkierungen anzeigen','Show connection point markers')),'drawing-options')}
        </div>
        <div class="toolbar-group output-tools" role="group" aria-label="${t('headingExport')}">${tool('btnExportPdf',t('toolExportPdf'),'pdf','PDF')}</div>
        <div class="toolbar-group ai-tools" role="group" aria-label="AI & MCP">${tool('btnToggleAiChat','AI Chat & MCP Bridge (Alt+A)','sparkle','AI','btn-ai-toggle')}</div>
        <div class="toolbar-group inspector-tools" role="group" aria-label="${t('tabProperties')}">${tool('btnToggleRightSidebar',t('toolToggleRight'),'right')}</div>
      </div>
    </header>
    <input type="file" id="menuFileInput" accept=".zw1,.zip,.edz,.wspak,.xml,.json,.elk,.001,.002,.003" multiple hidden>
    <input type="file" id="fileInput" accept=".zw1,.zip,.edz,.wspak,.xml,.json,.elk,.001,.002,.003" multiple hidden>
    <input type="file" id="imageFileInput" accept="image/*,.svg,.bmp" hidden>
  </div>`;
}

/** One popup at a time, positioned within the viewport, with mouse/touch and
 * keyboard access. Dropdowns stay usable even on a short landscape screen. */
export function bindAppHeaderMenus():{close:()=>void} {
  const chrome=document.querySelector<HTMLElement>('.app-chrome')!;
  const menus=[...chrome.querySelectorAll<HTMLElement>('[data-header-menu]')];
  const compact=document.getElementById('btnCompactMenu')!;
  const trigger=(m:HTMLElement)=>m.querySelector<HTMLButtonElement>(':scope > .menu-trigger')!;
  const popup=(m:HTMLElement)=>m.querySelector<HTMLElement>(':scope > .menu-dropdown')!;
  const options=(m:HTMLElement)=>[...popup(m).querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  let opened:HTMLElement|undefined;
  const closePopups=()=>{for(const m of menus){m.classList.remove('open');trigger(m).setAttribute('aria-expanded','false');}opened=undefined;};
  const focusReturn=()=>opened?.classList.contains('menu-item')&&chrome.classList.contains('compact-menu-open')?compact:opened?trigger(opened):compact;
  const close=()=>{const restore=opened&&popup(opened).contains(document.activeElement)?focusReturn():undefined;closePopups();chrome.classList.remove('compact-menu-open');compact.setAttribute('aria-expanded','false');restore?.focus();};
  const position=(m:HTMLElement)=>{
    const rect=trigger(m).getBoundingClientRect(),panel=popup(m),width=Math.min(320,window.innerWidth-16);
    panel.style.width=`${width}px`;panel.style.left=`${Math.max(8,Math.min(rect.left,window.innerWidth-width-8))}px`;
    panel.style.top=`${rect.bottom+4}px`;panel.style.maxHeight=`${Math.max(100,window.innerHeight-rect.bottom-12)}px`;
  };
  const open=(m:HTMLElement,focus=false,last=false)=>{if(!m.classList.contains('menu-item')){chrome.classList.remove('compact-menu-open');compact.setAttribute('aria-expanded','false');}closePopups();opened=m;m.classList.add('open');trigger(m).setAttribute('aria-expanded','true');position(m);if(focus){const all=options(m);(last?all.at(-1):all[0])?.focus();}};
  for(const m of menus){
    trigger(m).addEventListener('click',()=>{if(opened===m)closePopups();else open(m);});
    trigger(m).addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();open(m,true,e.key==='ArrowUp');}});
    trigger(m).addEventListener('mouseenter',()=>{if(opened&&m.classList.contains('menu-item')&&opened.classList.contains('menu-item'))open(m);});
  }
  compact.addEventListener('click',()=>{const next=!chrome.classList.contains('compact-menu-open');close();chrome.classList.toggle('compact-menu-open',next);compact.setAttribute('aria-expanded',String(next));});
  chrome.addEventListener('click',event=>{
    const element=event.target as Element,command=element.closest<HTMLElement>('[data-header-command]');
    if(command){close();document.getElementById(command.dataset.headerCommand!)?.click();}
    else if(element.closest('.menu-opt'))close();
  });
  document.addEventListener('pointerdown',event=>{if(!chrome.contains(event.target as Node))close();});
  chrome.addEventListener('focusout',event=>{if(event.relatedTarget&&!chrome.contains(event.relatedTarget as Node))close();});
  chrome.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&(opened||chrome.classList.contains('compact-menu-open'))){const active=focusReturn();close();active.focus();event.preventDefault();event.stopPropagation();return;}
    if(!opened)return;
    const all=options(opened),at=all.indexOf(document.activeElement as HTMLButtonElement);
    if(at>=0&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?all.length-1:(at+(event.key==='ArrowDown'?1:-1)+all.length)%all.length;all[index]?.focus();
    }else if(['ArrowLeft','ArrowRight'].includes(event.key)&&opened.classList.contains('menu-item')){
      event.preventDefault();const top=menus.filter(m=>m.classList.contains('menu-item')),i=top.indexOf(opened);open(top[(i+(event.key==='ArrowRight'?1:-1)+top.length)%top.length],true);
    }
    // Menu navigation (including Tab) must not rotate or edit the selected drawing.
    if(event.defaultPrevented||!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  });
  window.addEventListener('resize',close);
  return {close};
}
