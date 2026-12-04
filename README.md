<p align="center">
  <a href="https://vitals5.github.io/schematico/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="public/branding/schematico-banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="public/branding/schematico-banner-light.png">
      <img src="public/branding/schematico-banner.png" alt="Schematico Logo" width="620">
    </picture>
  </a>
</p>

<p align="center">
  <strong>Professional Schematic Diagrams &amp; Architectural Electrical CAD for Windows, Linux and Modern Web Browsers</strong>
</p>

<p align="center">
  <a href="https://github.com/vitals5/schematico/releases/latest"><img src="https://img.shields.io/github/v/release/vitals5/schematico?color=3182ce&label=Release&logo=github" alt="Release Version"></a>
  <a href="https://vitals5.github.io/schematico/"><img src="https://img.shields.io/badge/Web%20App-Live%20Demo-68d391?logo=googlechrome&logoColor=white" alt="Live Web App"></a>
  <a href="https://github.com/vitals5/schematico/actions/workflows/build-windows.yml"><img src="https://img.shields.io/github/actions/workflow/status/vitals5/schematico/build-windows.yml?branch=main&label=Windows%20Build&logo=windows" alt="Windows Build Status"></a>
  <a href="https://github.com/vitals5/schematico/actions/workflows/build-linux.yml"><img src="https://img.shields.io/github/actions/workflow/status/vitals5/schematico/build-linux.yml?branch=main&label=Linux%20Build&logo=linux" alt="Linux Build Status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License"></a>
  <a href="#supported-standards"><img src="https://img.shields.io/badge/Standards-DIN%20EN%2081346%20%7C%20IEC%2060617%20%7C%20DIN%20EN%2060617--11-f6ad55" alt="Engineering Standards"></a>
</p>

<p align="center">
  <a href="https://vitals5.github.io/schematico/"><strong>🚀 Launch Web App</strong></a> •
  <a href="https://github.com/vitals5/schematico/releases/latest"><strong>💾 Windows Download (.exe)</strong></a> •
  <a href="https://github.com/vitals5/schematico/releases/latest"><strong>🐧 Linux Download (.AppImage / .deb)</strong></a> •
  <a href="https://vitals5.github.io/schematico/landing.html"><strong>🌐 Landing Page (EN)</strong></a> •
  <a href="https://vitals5.github.io/schematico/landing-de.html"><strong>🇩🇪 Übersicht (DE)</strong></a> •
  <a href="#highlights--features"><strong>✨ Feature Overview</strong></a>
</p>

---

## AI providers and models

Open **AI & MCP → KI-Anbieter & Modell (BYOK)** or the assistant's gear button. Select **OpenRouter**, enter your own API key, click **Modelle aktualisieren**, choose a model and save. The searchable list comes from OpenRouter's API and includes models advertising tool support; it is cached locally and can be refreshed at any time. Google Gemini remains available as an alternative.

Keys, provider choice and model selection are stored locally in the browser or desktop profile, outside project files. Requests and the required drawing context go directly to the chosen provider. Model availability, pricing and usage limits depend on your OpenRouter account and the underlying provider. The connection test checks the key without generating a paid completion; an actual CAD request also requires an available model with tool support. Floor plan recognition additionally requires image support. The chat paperclip accepts images and PDFs as prompt references, with previews and removal before sending; choose a model advertising the corresponding input support. See [chat attachments](docs/ai-attachments.md) for limits and data handling.

Failed assistant actions now provide **Fehlerdetails anzeigen**, **Kurzbericht kopieren**, and **Fehlerbericht herunterladen**. The JSON report includes the failed arguments, project snapshot, model, app version and error phase for reproduction. Credentials are redacted; project and prompt data remain in the file. See [AI error reports](docs/ai-diagnostics.md).

## Checked schematic layout

The drawing assistant can propose complete circuits using library symbols, pin-to-pin connections and functional groups **without coordinates**. ELK graph placement, obstacle-aware orthogonal routing and an independent validator produce layout previews. Existing sheets or a selection can also be optimized while keeping objects fixed.

Automatic layouts start with whole-net Autoconnect construction: measured devices, actual library corners/T-pieces and connection directions determine the available rows and routing bands. If a complete construction does not fit, the planner tries additional sheets instead of accepting routed substitutes. Every visible connection, including both sides of a sheet reference, must be reproduced by the real Autoconnect detector without waypoints. Incomplete proposals cannot be applied; the legacy `preferAutoconnect: false` option cannot bypass the requirement. Manual editing and project import remain available.

Mixed device ports use measured, editable library elbows to bring side contacts into the reserved connection bands without replacing or scaling the original symbol. Neutral/protective return nets preserve their electrical connections without imposing a phase-flow hierarchy. Room-level planning groups are also tried as complete sheet units before finer partitions. Construction failures report their actual cause; a split estimate is not presented as proof of sheet overflow.

New AI functional groups are planning hints: when more sheets are needed, flat groups can form sheet-local fragments retaining their common origin and complete membership. `keepTogether: true`, nested groups, imported groups and existing manual groups remain atomic. Apply audits all original contact nets across the references, including separation of different nets with identical potential labels.

Existing aligned circuits first try a label-only repair: symbol positions, font sizes, cables and core assignments stay intact while component labels and unlocked free texts are moved within the sheet. This can optimize imported sheets with cable definitions without splitting them. The shared validator checks painted box contents separately from external port-routing reservations, and Autoconnect detection supports connections spanning the actual sheet dimensions. If this repair is insufficient, the general layout pipeline still runs; automatic multi-sheet distribution of cable definitions remains unsupported.

Long equipment labels in new non-socket AI drafts use display-only word wrapping; the stored text and font size remain unchanged. Multi-sheet planning also compares bounded electrical graph partitions to reduce sheet-to-sheet connections. Balanced partition candidates prevent highly connected tails from accumulating on one sheet. Automatic AI plans can compare up to 24 sheets; every accepted sheet still requires a complete checked Autoconnect construction.

Existing circuits can also be copied exactly to another page using `duplicate_schematic_page`, retaining their native library symbols and connections.

Only **Übernehmen / Apply** changes a layout proposal, as one undo step. Infeasible layouts return explicit issues and a proposed group split instead of shrinking symbols or fonts. Full-sheet utilization alone is not a quality guarantee. See [layout workflow, MCP tools and limitations](docs/layout.md).

## Shared project identity index

BMK plausibility checks, contact mirrors, reference navigation and terminal reports use a common derived index of pages, placements, ports, structure designations and article assignments. Identical tags in different plant/location contexts remain separate; blank tags do not create a device group. The read-only MCP tool `get_project_index` returns the same inspection messages as the UI.

Existing project JSON files need no migration. Designation groups are candidate identities, not verified physical-device counts. Imported device parts are treated conservatively. See [project index and limitations](docs/project-index.md).

**Project → Clean up imported data** provides a reviewable before/after preview for device inventories, terminals, BOMs and connection reports. It separates native graphics and device pins from physical devices, reports only assigned articles when selected, and combines unambiguous drawing/logical connection representations while retaining their source records. An additional option converts evidenced terminal designations into structured strips in the terminal editor. Missing or duplicate numbers and device ownership remain explicit review tasks; levels and bridges are never inferred from repeated tags. Applying stores undoable project rules and optional terminal metadata without changing drawing geometry, electrical topology or cabinet layouts. See [import cleanup](docs/import-cleanup.md).

The shared static conductor service follows permanent library port groups, wires and named sheet continuations. Separate phases and crossing paths remain distinct; equal potential names alone do not connect nets. Terminal reports trace routing pieces to their actual equipment targets, and layout application checks the original project-wide conductor partition. `get_electrical_nets` exposes the same topology and inspection messages to the assistant. Conditional contacts are not simulated; unknown import semantics remain unknown. See [electrical net service](docs/electrical-nets.md).

## Electrical project inspection

Electrical project inspection now uses one rule service across the editor, imports and AI tools. Findings include stable rule/cause IDs and precise sheet, component, pin and wire locations. Configure required/reserve ports, fixed potential constraints and part/reference policies in component properties. The inspection dialog supports navigation, refresh and a downloadable JSON report; `validate_electrical_project` provides the same findings to AI clients. Geometry remains a separate validation result. See [electrical inspection and coverage](docs/electrical-inspection.md). The review dialog also filters and groups findings by rule, page, full designation context and article-data provenance. Import records distinguish unread article data from an inspected empty field; grouping never assigns parts or confirms device identities. AI clients can page through the same groups with `get_inspection_review`.

Native project imports can also preserve embedded part masters and source references, linking them by original function identity. Variants, additional parts, zero/unknown quantities and unplaced references remain available; properties and BOM/PDF use the preserved data. The Project menu can reconcile missing article data from an original archive into an edited drawing, with scoped source identities, a conflict preview, explicit confirmation for older source records and a single undo step. See [imported articles and quantity limitations](docs/imported-articles.md).

The article workbench edits main/accessory assignments, stores a local IndexedDB catalog with CSV/JSON exchange, opens filtered inspection findings for batch correction, and checks recorded function/pin specifications. Explicitly confirmed main/secondary device links prevent duplicate BOM counting; used catalog snapshots travel with the project. See [article workbench and device counting](docs/article-workbench.md).

Article findings now open a combined correction workspace: stage article/device/function edits, compare new, changed and no-longer-reported findings across the project, then apply the complete draft as one undoable transaction. The project report reruns with its filters retained. See [combined correction workflow](docs/engineering-assistants.md#gemeinsamer-entwurf-für-geräte--und-artikelkorrekturen).

The device navigator manages planned devices and links to placed main/secondary representations. Terminal/cable tools now show clickable terminal-strip rails and cable/core diagrams, with a contextual properties panel, searchable graphic/list views and finding filters. The central [terminal editor](docs/terminal-editor.md) can create empty or populated strips directly, suggest free numbering, extend existing strips and place library terminals on suitable/new drawing sheets without unintended automatic bridges. It combines strip navigation, physical assembly order, levels, partial placements, shared parts/accessories, bridges and findings in one workspace. Changes accumulate in an isolated draft with local undo, before/after review and one application undo step. Explicitly confirmed multi-level devices are counted once in the BOM. The tools correct sides, levels, bridges, reserve cores and wire assignments, and export complete manufacturing CSV lists. Function specifications use a table editor. See [device and wiring workflows](docs/device-and-wiring-tools.md). An optional [team catalog service](docs/team-catalog.md) adds personal read/write access, immutable SQLite revisions and conflict-aware synchronization; local operation remains available.

Evidence-based cable repair proposals, BMEcat manufacturer imports and exact article-function suggestions help resolve inspection findings. Confirmed device identities govern cross-references and PDF links. Central potential definitions preview controlled propagation of conductor names, colors and cross-sections without changing net connectivity. Each applied proposal supports undo. Article-wise snapshot updates preserve quantities and accessories. Explicit repeated function views and required representations are checked per confirmed device. The saved inspection worklist tracks reasons and baseline comparisons without hiding electrical findings. See [engineering review assistants](docs/engineering-assistants.md). The [management interface](docs/management-ui.md) provides a device navigator with contextual properties, consistent dialogs and dedicated wiring tabs. A [shared JSON article catalogue on GitHub](docs/github-catalog.md) loads at startup with an offline cache; anonymous publication uses a prepared submission Worker and GitHub Actions, enabled after server secrets and the service URL are configured.

[Article package imports](docs/article-packages.md) support structured WSPAK article JSON and EDZ article XML in ZIP or 7z containers, with preview and local catalogue storage. Readable embedded 2D macros are retained with their articles and can be placed using their original library geometry. Unsupported binary libraries and 3D macros are preserved as original files with explicit diagnostics. The manufacturer portal can be opened in the browser for sign-in and downloads; portal access remains manual, without integrated API search. WSPAK metadata can also be paired with a matching DWG/DXF through a preview that confirms units, labels and directional pins. The result is an editable library symbol with normal autoconnect. DWG conversion runs locally in a separate, independently usable GPL-3.0 CAD converter; its license and complete corresponding source are included. The main application reads standard DXF without linking the DWG engine.

## Connection list and wiring navigator

Open **Project → Connection list / wiring navigator** for graphical source/target cards, a side panel with network participants, project-wide connections, search, connection type, page and issue filters, source/target navigation, cable/core assignments and CSV/PDF export. Explicit physical conductor lengths can be entered in millimetres with undo/redo; drawing geometry is never used to infer them. Reports list recorded connection segments and identify unresolved data. See [connection navigator](docs/connection-navigator.md).

A shared **Focus lens** in the PLC/bus, connector, connection, terminal/cable workspaces adds graphic-only zoom, fit, a clickable overview map and keyboard-accessible object navigation. Highlight saved relationships or jump through displayed objects with findings while keeping property drafts intact. Previous/next navigation and a properties action support stepwise inspection. **View in drawing** focuses an explicitly assigned device and provides a return button that preserves open workspace drafts; multiple device targets can be selected. Focus is based on explicit memberships, mappings and real net identities; the current filters and graphic limits still apply. See [graphical workspace navigation](docs/management-ui.md#fokuslinse-für-grafische-arbeitsbereiche).

## Project revisions and electrical dimensioning

**Project → Project revisions & approvals** stores named, compressed project snapshots with author, reason and SHA-256 integrity checks. Compare object properties and graphical before/after views, approve immutable archive records, or create a working copy with an automatic backup. Released records survive drawing undo. Revision lists and complete comparison reports export to PDF/CSV/JSON. See [project revisions](docs/project-revisions.md).

**Reports → Electrical dimensioning** calculates DC, single-phase and balanced three-phase voltage drop and conductor losses. Optional checks cover explicitly sourced ampacity/overload data, fault-loop/disconnection and breaking capacity, adiabatic conductor protection, and documented manufacturer selectivity limits. The connection navigator can open an associated circuit; adopted physical source data is tracked for changes. Findings open the matching calculation directly from electrical inspection. Inputs, formulas, assumptions and results travel with the project and export as JSON/CSV/PDF. See [electrical dimensioning and calculation scope](docs/electrical-dimensioning.md). Articles can store sourced electrical ratings (voltage, current type, poles, protective ratings, conductor data and manufacturer curve points). The circuit assistant compares cable/protection combinations against explicit installation inputs, adopts selected ratings and proposes a new editable AC feeder sheet through the verified Autoconnect preview. Device assignments and the calculation are applied together; missing data remains visible. A dedicated part picker provides role-aware search, manufacturer/project filters, rating details and exact variant selection. Selected cables and protective devices can stay fixed while comparing alternatives. **Protection coordination** overlays explicitly classified manufacturer overcurrent points on a logarithmic time-current chart, with exact point inspection, table editing and a sourced vector PDF report. Residual-current curves are kept separate; the graphic does not infer selectivity or backup protection.

**Reports → Change impact** compares the working project with a saved reference revision, identifies affected circuits and documents, and keeps unassigned electrical changes visible. Jump to the relevant editor, track reviews with author and reason, and preview explicit part-rating or physical conductor-data adoption as one undoable transaction. New relevant changes invalidate prior review notes; released archives remain immutable. Export the complete worklist as JSON, CSV or landscape PDF. See [change impact](docs/change-impact.md).

**Cable parts and real lengths** connect cable management, circuit calculations and the BOM. Assign an exact cable article, explicitly adopt sourced nominal data and link the relevant calculations after preview. The parts list sums physical cable lengths in metres, keeps unknown lengths visible and separates them from pieces. Cable cards, cable reports and project PDF include the assignment; later source changes are flagged. See [cable articles and circuit bindings](docs/cable-articles.md).

## Complete project PDF

The central **PDF** dialog combines drawing sheets, saved cabinet layouts with vector device fronts, terminal/cable/connector/wiring reports using the saved designer templates, the complete PLC/bus/KNX/building-automation table, dimensioning records, revision lists and the BOM. Select sections independently, retain each report's paper size with landscape wrapping and pagination, and navigate with bookmarks and links to exported drawing sheets. Cabinet-only and report-only documents have no leading blank sheet. Every generated page uses the project title block with reserved content space and actual PDF page counters; standalone cabinet and navigator reports use the same frame. See [PDF project documentation](docs/pdf-export.md).

## Cabinet layout in 2D

The cabinet work surface and library thumbnails use the editor's dark appearance with contrasting labels, field guides and selection markers. SVG/PDF exports retain a light print palette; geometry and saved project data are shared.

**Meter cabinet templates** provide 1–7 configurable fields and heights of 950, 1100, 1250 and 1400 mm. Choose meter, distribution or spare fields; each template inserts a new editable layout with TH35 rails, clear meter areas and visual field guides. The guides are included in SVG/PDF, while rails remain ordinary editable objects. Dimensions are generic planning values rather than a specific manufacturer product.

**Project → Cabinet layout 2D**, or the **Cabinet** toolbar button, switches the main editor to the cabinet workspace with library/tools on the left, the drawing in the centre and properties on the right. **Drawing / floor plan** returns to the schematic without opening a separate window. Project save flushes valid cabinet drafts; unapplied changes are protected when switching views. The workspace provides millimetre-based mounting plates, rails, wiring ducts and device footprints linked to the schematic. Use structured main-article dimensions or explicitly entered sizes, place devices in free grid-aligned gaps, drag rails together with their mounted devices and inspect collisions, clearances, plate bounds and duplicate placements. Local draft undo/redo, checked project transactions, SVG/PDF export and drawing navigation are included. Layout references do not duplicate BOM articles or alter electrical wires. See [cabinet layout](docs/cabinet-layout.md).

A built-in standard library adds 104 generic cabinet forms: circuit breakers, RCDs/RCBOs, fuses, surge protection, contactors, terminals, power supplies, meters, PLC/KNX devices, drives and accessories. Search by family, preview fronts, insert batches on rails or assign a front view to an existing project device. Generic dimensions remain editable planning defaults; these mechanical parts do not create circuit devices or BOM entries.

## Manufacturing report designer

**Reports → Manufacturing reports & designer** provides terminal, cable/core, connector and wiring tables with project-saved templates. Choose columns, headings, order, width weights, font size and A3/A4 landscape; filter and sort the report, inspect paginated previews and export PDF/CSV. Preview and PDF share measured line wrapping and page breaks, including continued long rows. Templates support JSON exchange, copying, removal and undo. Report navigation can inspect assigned devices without rebuilding autoconnect. See [report designer](docs/report-designer.md).

## Plug and socket management

**Project → Plug and socket navigator** shows clickable housing/contact cards and saved counterpart mappings alongside the full list. It manages housings, contact positions, explicit free/reserve states, library-pin assignments and one-to-one counterpart mappings. Changes use preview/apply and undo. Search, drawing navigation, shared inspection findings and CSV/PDF connector plans are included. Counterpart mappings document mechanical pairing without adding electrical connections or duplicate BOM articles. See [connector management](docs/connectors.md).

## Macro parameters and named value sets

The macro browser now offers **Parameter & Wertesätze…** for editable text/structure bindings, defaults, named value sets and a preview before placement. External and built-in macros save as local copies; portable macro exports retain configuration. Existing native variables use the same placement dialog. See [macro parameters](docs/macro-parameters.md).

## PLC and bus engineering

**Project → PLC and bus engineering** manages controllers, racks/slots, DI/DO/AI/AO channels, CPU-scoped addresses and signal texts. Signal, supply and common pins can be assigned separately. Documented bus networks include participants and port links, with configuration checks, preview/apply, undo, drawing navigation and CSV/PDF reports. An overview dashboard, clickable PLC module/channel cards, bus topology diagrams and KNX sender/group/receiver views simplify navigation. A shared side panel edits their properties; the searchable list remains available. Import/export tools are grouped under **Data & reports**. These records do not alter electrical connectivity or configure hardware. KNX TP/IP adds individual addresses, separate group addresses and communication-object/DPT assignments. Loxone Link, Tree and Air use explicit interfaces/branches with protocol-specific topology and capacity checks; Air associations remain wireless. Missing lengths and unknown limits stay visible. Native KNX group-address XML import/export preserves range metadata and DPT sequences, with a checked update preview and stable assignment IDs; see [KNX XML exchange](docs/knx-xml.md). Template-based [AutomationML APC exchange](docs/automationml.md) imports supported CPUs, modules, channels and linked tags, then writes checked edits back into the preserved native template; hardware and unmodeled bus/library data remain intact. Editable CSV exchange supports spreadsheet bulk editing, stable IDs, stale-record detection and a checked, atomic reimport with undo. See [PLC and bus engineering](docs/automation.md), [spreadsheet exchange](docs/automation-exchange.md) and the [official source register and limits](docs/automation-sources.md).

## About Schematico

**Schematico** is an open-source CAE and CAD suite engineered for electrical engineers, control panel builders, master electricians, and automation specialists.

The software unites two essential electrical engineering workflows into one modern, responsive interface:
1. **Industrial Schematic Diagrams:** Multi-sheet circuit and control schematics adhering to international engineering standards, featuring directional wire autoconnect, dynamic contact mirrors, and sheet-spanning cross-references.
2. **Architectural Electrical Installation:** Scaled floor plans with configurable wall thicknesses, windows, doors, over 66 standardized installation symbols, and elegant curved wiring routes (*arcWires*).

### Supported Standards
- **DIN EN 81346-1 / DIN EN 81346-2:** Structuring principles and reference designation system (RDS / BMK: `=Plant +Location -Device:Terminal`).
- **IEC 60617 / DIN EN 60617:** Graphical symbols for circuit diagrams (switching devices, contactors, motors, transformers, protection gear, PLC modules).
- **DIN EN 60617-11:** Architectural and building installation diagrams (switches, power sockets, sensors, automation actuators, distribution boards).
- **DIN EN ISO 7200:** Standardized title blocks with automated multi-sheet project metadata synchronization.

---

## Screenshot Gallery

<!-- ======================================================================= -->
<!-- SCREENSHOT 1: Main Editor (Industrial Schematic Diagram)                -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — 24V_dc_control_circuit.sch</b>
    </p>
    <a href="docs/screenshots/01-schematic-editor.png">
      <img src="docs/screenshots/01-schematic-editor.png" alt="Schematico Main Editor: Industrial Schematic with Wire Autoconnect" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Main Editor: Multi-sheet project structure (DIN EN 81346), control schematic with autoconnect, contactors, indicators, and live property inspector.</i>
    </p>
  </div>
</div>

---

## Highlights &amp; Features

### 1. Industrial Schematics &amp; Intelligent Wiring Logic
- **Component Placement &amp; Grid:** Place, rotate, and align components on a standard 8 mm grid with optional 4 mm half-grid precision.
- **Directional Ports &amp; Autoconnect:** Component pins feature directional connection vectors (`top`, `bottom`, `left`, `right`). Aligned ports automatically connect upon placement. Orthogonal routing calculates clean paths with standard clearance.
- **Junctions &amp; Jumpers:** Automated T-junctions on wire splits and optical wire bridges to eliminate ambiguous net crossings.
- **Connection Editing:** T-piece, corner and crossing pin handles are hidden in the normal view and appear in wire mode. The electrical contacts remain available for snapping and Autoconnect.
- **Cable Definitions &amp; Core Colors:** Assign multi-conductor cables (e.g. `NYM-J 5x1.5`, `ÖLFLEX 4G2.5`) across crossing lines with core color codes and shielding.
- **Location Boxes (+S1 / +ET1):** Spatial and functional device grouping for enclosures, control desks, and field junction boxes with customizable bounding borders.

<!-- ======================================================================= -->
<!-- SCREENSHOT 2: Architectural Floor Plan & Electrical Installation       -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — floor_plan_installation_ground_floor.sch</b>
    </p>
    <a href="docs/screenshots/02-installation-plan.png">
      <img src="docs/screenshots/02-installation-plan.png" alt="Schematico Electrical Installation Plan per DIN EN 60617-11" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Building &amp; Electrical Installation (DIN EN 60617-11): Scaled floor plan with wall thicknesses, doors, windows, multi-gang socket combos, and switches.</i>
    </p>
  </div>
</div>

### 2. Architectural Floor Plans &amp; Installation Diagrams (DIN EN 60617-11)
Schematico provides a dedicated **Installation Plan Page Type** for residential, commercial, and industrial facilities:
- **Floor Plan Import &amp; 2-Click Calibration:** Load building plans (`PNG`, `JPEG`, `PDF`) directly onto the canvas. Calibrate real-world scale in seconds: click two reference points (e.g. an exterior wall), enter the distance in meters, or select standard architectural scales (1:50, 1:75, 1:100 for DIN A3).
- **Distortion-Free Rescaling:** Change scale anytime (e.g. from 1:75 to 1:50). Walls, openings, symbols, and dimensions scale proportionally and reliably.
- **Walls, Doors &amp; Windows:**
  - **Walls:** Draw with standardized wall thicknesses (11.5 cm, 17.5 cm, 24 cm, 36.5 cm) with orthogonal snapping and miter corner merging.
  - **Doors:** Configurable doors with wall opening cutouts, frame ticks, door leaf, and swing arc per DIN Left / DIN Right (`left_in`, `right_in`, `left_out`, `right_out`, pocket sliding door).
  - **Windows:** Double-glazed architectural representation with jamb boundaries.
  - **Sectional Doors:** Garage doors with slats and ceiling guide rails.
- **Over 66 Installation Symbols per DIN EN 60617-11:**
  - **Sockets:** Single, double, triple, 4-gang, and 5-gang horizontally and vertically combined. Includes IP44 wet-room, switched, and USB outlets.
  - **Switches:** Single-pole, two-way, intermediate, series, pushbuttons, and dimmers.
  - **Smart Home &amp; Building Automation:** Neutral bus symbols for 2-gang/4-gang push-button sensors, room temperature controllers (RTC with LCD display), touch panels, 360° presence detectors, and magnetic window contacts (KNX, Loxone, DALI, Modbus).
  - **Lighting &amp; Power:** Ceiling lights, wall sconces, downlights, LED strips, emergency lights, CEE 16A/32A high-voltage sockets, sub-distribution boards, and meter cabinets.
  - **Telecom &amp; Safety:** Network outlets (RJ45 Cat.6a/Cat.7), TV/SAT jacks, intercoms, smoke alarms, and main equipotential bonding bars (PE/PAS).
- **Magnetic Wall Snapping:** Devices snap magnetically to the nearest wall surface and align parallel or perpendicular automatically.
- **Curved Routing Lines (`arcWires`):** Connect switches, outlets, and fixtures with smooth Bézier arcs. Assign circuit tag (`F1 / W1`), phase (`L1`, `L2`, `L3`), cable type, and wire color.

<!-- ======================================================================= -->
<!-- SCREENSHOT 3: Intelligent Cross-References & Interruption Points         -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — pv_system_interruption_points.sch</b>
    </p>
    <a href="docs/screenshots/03-cross-references.png">
      <img src="docs/screenshots/03-cross-references.png" alt="Schematico Interruption Points with Cross-References and Cable Definitions" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Intelligent Cross-References: Automatic sheet and column references (/1-1.2, /1.2) with cable bundle definitions (-Backup 5x6 mm²).</i>
    </p>
  </div>
</div>

### 3. Bidirectional Cross-References &amp; Fast Navigation
- **Direct Navigation via Ctrl + Click:** Hold `Ctrl` and click any coil, contact, interruption point, or installation symbol to instantly jump to its reference target on any project sheet.
- **Inspector Quick Navigation:** The properties inspector displays all linked targets with one-click navigation buttons.
- **Interactive PDF Hyperlinks:** Vector PDF exports include full PDF annotation links for one-click navigation across the entire drawing set in any standard viewer.
- **Shared Library Graphics:** PDF exports use the editor's library symbol contours, connection positions, label anchors and stroke styles. Editing handles are excluded from the printed drawing.

<!-- ======================================================================= -->
<!-- SCREENSHOT 4: Property Inspector & Device Tagging                       -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — symbol_properties_dialog.sch</b>
    </p>
    <a href="docs/screenshots/04-properties-inspector.png">
      <img src="docs/screenshots/04-properties-inspector.png" alt="Schematico Symbol Properties Dialog and Device Tagging" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Properties Modal: Standard device tag (-F0), full hierarchical designation (=Plant+Location-F0), terminal pin mappings, and technical characteristics.</i>
    </p>
  </div>
</div>

### 4. Standard Device Tagging &amp; Property Inspector (DIN EN 81346-2)
- **Hierarchical Device Tagging:** Full structure support for plant (`=`), location (`+`), and device reference designator (`-`).
- **Comprehensive Technical Data:** Manage function descriptions, engraving texts, electrical ratings (e.g. `NH 35 A`), and pin designators (1 to 6).
- **Display &amp; Engraving Control:** Granular control over font sizing, positioning, text alignments, and individual field visibility.

<!-- ======================================================================= -->
<!-- SCREENSHOT 5: High-Capacity Macro Library                               -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — macro_library_browser.sch</b>
    </p>
    <a href="docs/screenshots/05-macro-library.png">
      <img src="docs/screenshots/05-macro-library.png" alt="Schematico High-Performance Macro Library" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Macro Browser: Connect local manufacturer folders (e.g. Schneider Electric), live search, and drag-and-drop placement of window macros (.EMA) and page macros (.EMS).</i>
    </p>
  </div>
</div>

### 5. High-Capacity Macro Library
- Connect external directories containing macro collections with zero performance lag.
- Fast preview, search filtering, and drag-and-drop placement for:
  - Window macros (`.ema`)
  - Page macros (`.ems`)
  - Component packages (`.edz`)
  - 2D enclosure and mounting outlines (`.fp1`)
- Adjust parametric macro variables and device tags directly prior to placement.

### 6. Multi-Sheet Project Management &amp; Title Block Sync
- Structure complex projects across cover sheets, circuit schematics, architectural installation plans, and parts lists.
- **Automated Metadata Synchronization:** Central project parameters (project name, commission, plant, location, author, date, revision) synchronize live across all title blocks (DIN EN ISO 7200) and cover forms.
- Reorder pages via quick navigation buttons with automatic sheet renumbering.
- Export and import individual installation or schematic sheets as JSON for modular reuse.

### 7. Print-Ready Vector PDF Exports &amp; Bill of Materials (BOM)
- Generate razor-sharp vector PDFs in DIN A3 and DIN A4, always in landscape orientation.
- Switch between full-color and high-contrast monochrome printing modes.
- Fully linked cross-reference navigation for interactive digital reviews.
- Automated Bill of Materials (BOM) generation with part numbers, manufacturers, ratings, and quantity rollups.

<!-- ======================================================================= -->
<!-- SCREENSHOT 6: Print-Ready Vector PDF Export                             -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 960px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — export_heating_distribution.pdf (DIN A3)</b>
    </p>
    <a href="docs/screenshots/06-pdf-export-sheet.png">
      <img src="docs/screenshots/06-pdf-export-sheet.png" alt="Schematico Print-Ready DIN A3 Vector PDF Export" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Print-Ready Vector PDF Export: DIN A3 landscape with standardized title block (DIN EN ISO 7200), power rails, RCDs, motor circuits, and clickable cross-references.</i>
    </p>
  </div>
</div>

<!-- ======================================================================= -->
<!-- SCREENSHOT 7: Smart PDF Export Dialog                                   -->
<!-- ======================================================================= -->
<div align="center">
  <div style="border: 1px solid #30363d; border-radius: 10px; background: #0d1117; padding: 12px; margin: 20px 0; max-width: 640px;">
    <p align="left" style="margin: 0 0 10px 4px; font-family: monospace; font-size: 12px; color: #8b949e;">
      🔴 &nbsp; 🟡 &nbsp; 🟢 &nbsp; <b>schematico — export_settings_dialog.sch</b>
    </p>
    <a href="docs/screenshots/07-pdf-export-dialog.png">
      <img src="docs/screenshots/07-pdf-export-dialog.png" alt="Schematico PDF Export Configuration Dialog" width="100%" style="border-radius: 6px; display: block;" />
    </a>
    <p align="center" style="margin: 10px 0 2px 0; font-size: 13px; color: #8b949e;">
      <i>Smart PDF Export Dialog: Batch processing for entire multi-page projects (46 pages), DIN A3 / A4, color schemes, bookmarks, and automated Bill of Materials (BOM).</i>
    </p>
  </div>
</div>

### 8. PWA, Tablet &amp; Touch Optimization
- **Offline-First &amp; Installable:** Install as a Progressive Web App (PWA) directly on tablets (iPad, Android, Surface) and desktops.
- **Fluid Gesture Controls:** Smooth panning and two-finger pinch-to-zoom centered on gesture coordinates.
- **HUD Magnifier Preview:** Dragging components, walls, or openings automatically activates a magnified loupe preview in the opposite corner of the viewport to keep target snap points unobstructed.

---

## Comparison: Schematico vs. Alternatives

| Feature / Capability | Schematico | Simple Vector Tools (Visio, Draw.io) | Heavyweight Enterprise CAE |
| :--- | :---: | :---: | :---: |
| **Electrical Logic &amp; Autoconnect** | **✓ Yes** (Directional Vectors) | ✗ No (Pure graphical lines) | ✓ Yes |
| **Contact Mirrors &amp; Cross-References** | **✓ Yes** (Automated &amp; interactive) | ✗ Manual text typing | ✓ Yes |
| **Building Installation (DIN EN 60617-11)** | **✓ Fully Integrated** | ▲ Incomplete generic stencils | ▲ Expensive extra module |
| **Curved Routing Lines (arcWires)** | **✓ Yes** (Smooth &amp; taggable) | ✗ Cumbersome manual drawing | ▲ Limited |
| **Macro Compatibility (.ema, .ems)** | **✓ Yes** (Extensive Libraries) | ✗ No | ✓ Yes |
| **Supported Platforms** | **Windows, Linux Desktop &amp; Web (PWA)** | Mostly Web only | Mostly Windows Desktop only |
| **Offline Operation &amp; Privacy** | **100% Local** (Zero cloud dependency) | ▲ Cloud storage required | 100% Local |
| **License &amp; Cost** | **Free &amp; Open Source (MIT)** | Freemium / Monthly subscriptions | Very costly multi-thousand € licenses |

---

## Keyboard Shortcuts

| Shortcut | Scope | Function |
| :--- | :--- | :--- |
| **Ctrl + Click** | Canvas | Jump directly to cross-reference partner on any page |
| **Ctrl + A** | Canvas | Select all elements on current page |
| **Ctrl + G** / **Ctrl + Shift + G** | Canvas | Create permanent group / Dissolve group |
| **Ctrl + C** / **Ctrl + X** / **Ctrl + V** | Canvas | Copy / Cut / Paste |
| **Ctrl + D** | Canvas | Duplicate selection with automated BMK index increment |
| **Ctrl + Z** / **Ctrl + Y** | Canvas | Undo / Redo |
| **Delete** / **Backspace** | Canvas | Delete selected components, wires, walls, or texts |
| **F2** / **Enter** | Canvas | Open properties modal or focus inspector |
| **R** | Canvas | Rotate selected element 90° clockwise |
| **D** / **W** | Canvas | Switch to wire drawing mode |
| **Insert** | Canvas | Open symbol catalog |
| **F** | Canvas | Fit entire sheet to viewport |
| **H** | Canvas | Toggle between full grid (8 mm) and half grid (4 mm) |
| **Middle Click + Drag** | Canvas | Pan drawing area |
| **Mouse Wheel** | Canvas | Smooth zoom relative to cursor position |
| **Esc** | Canvas | Cancel active tool / Deselect all |

---

## Supported File Formats

### Import
- **Schematico Projects:** Native JSON format (`.json`).
- **Standard Archive Packages:** Unpack `.zw1`, `.zip`, and split multi-part archives (`.001`, `.002`) directly in the browser via integrated WebAssembly 7-Zip.
- **Version-aware project tables:** Read native table capacities from their source indices, including allocated empty tables, while retaining indexed object/type checks and embedded symbol and article assignments. See [project import](docs/project-import.md).
- **Macros &amp; Components:** Window macros (`.ema`), page macros (`.ems`), component data (`.edz`), and 2D cabinet outlines (`.fp1`).
- **Floor Plans &amp; Blueprints:** Architectural graphics (`PNG`, `JPEG`, `WebP`, `PDF`).

### Export
- **Print-Ready Vector PDF:** High-resolution DIN A3/A4 documents with clickable cross-reference hyperlinks.
- **Native JSON Project:** Complete, lossless project backups containing symbol master data, nets, and metadata.
- **Bill of Materials (BOM):** Tabular parts list exports and formatted PDF reports.
- **Macro Export:** Export selected circuit elements as `.ema` or entire sheets as `.ems`.

---

## Development &amp; Build

### Prerequisites
- **Node.js 22 or higher**
- **npm**

### Quickstart

```bash
# Clone repository
git clone https://github.com/vitals5/schematico.git
cd schematico

# Install dependencies
npm ci

# Start local development server with hot reload
npm run dev
```

The application runs locally at `http://localhost:5173`.

### Testing &amp; Building

```bash
# Run comprehensive automated test suite
npm test

# Create production web bundle (Vite + TypeScript)
npm run build

# Preview production build locally
npm run preview

# Package Windows installer & portable executable
npm run dist:win

# Package Linux x64 AppImage & Debian package
npm run dist:linux

# Verify both Linux packages and launch the packaged app (Linux + Xvfb)
npm run test:linux
```

---

## Desktop Applications (Windows & Linux)

Download desktop packages for Windows and Linux x64 from the [latest release](https://github.com/vitals5/schematico/releases/latest).

Windows packages:
- **`Schematico.Setup.<version>.exe`**: Guided installer with Start Menu and Desktop shortcuts.
- **`Schematico.<version>.exe`**: Standalone portable version requiring no administrator privileges.

**Updates:** Use **Help → Check for updates** (or the button in **About Schematico**) to compare your version with the latest stable GitHub release. The download button opens the release page in your browser. No automatic installation or project upload takes place. Offline and GitHub request-limit errors can be retried.

**Recent files:** Use **Project → Recent Files** to reopen the last ten successfully opened or saved projects. Windows and Linux retain the original paths and reopen the current files; multipart archives remain one entry. Browser file handles are retained where supported. Otherwise, a clearly labeled local project copy is stored in this browser and opens at its last recorded state. Larger copies require selecting the source file again. Entries survive restart when local storage is available. Remove individual entries or clear the list without deleting project files. Unsaved edits require confirmation before switching through the history.


Linux x64 packages use the same application, native file dialogs, macro library and branding:
- **`Schematico-<version>-linux-x64.AppImage`**: Portable application. Make it executable before launching (`chmod +x Schematico-*.AppImage`). Systems without FUSE can use the AppImage runtime's `--appimage-extract-and-run` option.
- **`Schematico-<version>-linux-x64.deb`**: Debian/Ubuntu package with application-menu entry and icon; install with your package manager.

The Linux build runs on pushes, pull requests and manual dispatch. Its `Schematico-Linux-x64` artifact is downloadable from the [workflow run](https://github.com/vitals5/schematico/actions/workflows/build-linux.yml). A smoke check extracts both packages, verifies their metadata and branding, then launches the packaged editor under Xvfb and checks the native macro bridge. The test uses an isolated temporary profile. Without Xvfb, `npm run test:linux -- --packages-only` performs just the package checks.

New tagged releases (`v*`) automatically receive Linux packages alongside the Windows binaries and web archive. Existing release tags are not moved or rebuilt automatically. The Linux build currently targets x64; ARM packages are not generated.

---

## License

Schematico is open-source software licensed under the [MIT License](LICENSE).  
The embedded WebAssembly 7-Zip decompression library is distributed under the LGPL (see [public/licenses/7zip-wasm.txt](public/licenses/7zip-wasm.txt)).

The optional graph-layout library elkjs is distributed under EPL-2.0; see [license and corresponding source](public/licenses/elkjs.txt).

**AI session diagnostics:** Click **⇩ Session-Diagnose exportieren** in the AI panel after reproducing a problem, before reloading or clearing the chat. The download is a ZIP containing the complete diagnostic JSON, compressed locally to make large sessions easier to share. It includes chat, current project, chronological tool arguments/results, provider exchanges, layout inputs/candidates/rejections and applied layouts, errors, environment and build revision. Configured API keys and credential fields are redacted; attachment contents are omitted. The file contains project/chat data and should be reviewed before sharing. Recording is local, limited to the current app session and bounded to 500 events / approximately 32 MB of serialized event data; omitted events and oversized records are explicitly marked. No automatic upload takes place.

The optional standalone DWG-to-DXF converter is GPL-3.0 software and ships with its license and corresponding source. See [CAD converter licensing and build](tools/cad-converter/README.md). The main application uses the MIT-licensed `dxf-parser` for DXF geometry.
