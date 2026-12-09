# Patent Tab Redesign, Exact Patent Lookup & Clean Saved & Recent View Plan

This plan streamlines the **Saved & Recent** tab by removing the Tracked Patent & Journal Dossiers list, renames the **Patent Brief** tab to **Patent**, reorganizes the **Patent** tab top-to-bottom (`Patent Brief & Description` → `Original Patent Figures` → `Original Patent PDF Specification`), and adds a dedicated **Exact Patent Number** search bar to pull and analyze any patent directly.

## User Review & Critical Decisions

> [!IMPORTANT]
> Confirmed scope and layout decisions from your requests and clarifications:

- **Confirmed Decision 1 — Clean Saved & Recent Tab**: Remove the bottom **Tracked Patent & Journal Dossiers** section from **Saved & Recent**, leaving a focused two-column workspace for **Saved & Bookmarked Patents** and **Recently Clicked Patents**.
- **Confirmed Decision 2 — Tab Naming**: Rename the **Patent Brief** navigation tab to **Patent** across desktop and mobile headers as well as cross-tab open actions.
- **Confirmed Decision 3 — Exact Patent Number Search**: Add a search input on the **Patent** tab that looks up a patent strictly by exact publication number (e.g., `EP4215033A1`, `US11547052B2`, `JP2020528275A`).
- **Confirmed Decision 4 — Full-Width Stacked Patent Layout**: Place **Patent Brief & Description** at the top of the **Patent** tab, followed by full-width **Original Patent Figures** (Figure 1 displayed by default with clickable Figure 2..N tabs), followed by full-width **Original Patent PDF Specification** (multi-page canvas reader or extracted text fallback).

---

## 1. Overview & Core Concept

- **What It Does**:
  - Turns the **Patent** tab into a direct patent lookup and reading workbench: enter any exact patent publication number to immediately retrieve its title, abstract, NASA TRL readiness benchmark, original drawing plates, and full PDF specification—or switch between already-loaded patents—with the technical summary front and center at the top.
  - Simplifies **Saved & Recent** into a clean personal library containing only patents the user has bookmarked or recently clicked.
- **Target Audience / Persona**: Agricultural R&D engineers and patent researchers who already have specific patent publication numbers to inspect alongside patents discovered via guided search.
- **Key Value**: Faster single-column reading flow (summary first, then drawings, then full specification PDF), instant exact-number patent lookup without leaving the Patent tab, and a clutter-free personal Saved & Recent workspace.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Exact Patent Number Lookup on the Patent Tab**:
   - At the top of the **Patent** tab, a prominent inline search bar accepts an exact patent publication ID (`Search by patent number, e.g. EP4215033A1 or US10980168B2`) with a **Look Up Patent** action button.
   - Submitting a patent number normalizes whitespace/punctuation and checks whether that patent is already loaded in the workspace; if found, it switches immediately and logs the visit to **Recently Clicked Patents**.
   - If the patent is not yet loaded, the backend fetches the official patent page (title, abstract, figures, PDF URL, claims, and technical description), runs NASA TRL calibration and figure-grounded 3D/risk analysis (honoring the active diagram guardrail), activates the newly loaded patent at the top of the **Patent** tab, and records it in **Recently Clicked Patents**.
   - If the input is not a valid patent publication format or cannot be found on the registry, a clear inline error alert explains why without disrupting the currently displayed patent.
2. **Top-to-Bottom Patent Inspection Flow**:
   - **1. Patent Header & Exact Lookup Bar**: Patent title, patent ID, NASA TRL readout, bookmark toggle, dossier switcher, exact patent search form, and `Open in 3D Blueprint Lab` CTA.
   - **2. Patent Brief & Description (Top, Full Width)**: Displays the Patent vs. Baseline Equipment **NASA TRL** comparison panel, **Abstract / Claims Summary**, **3D Synthesis Reference**, and **Original Registry & Journal Sources** in a balanced horizontal grid so engineers read the technical brief first.
   - **3. Original Patent Figures (Middle, Full Width)**: Displays Figure 1 immediately with numbered tabs (`Figure 1`..`Figure N`), `Prev`/`Next`, `Full Size` lightbox, and manual diagram upload.
   - **4. Original Patent PDF Specification (Bottom, Full Width)**: Renders the multi-page `<canvas>` PDF reader with page navigation, zoom, `Fit Width`, `Download PDF`, and extracted claims/description fallback when no hosted PDF exists.
3. **Streamlined Saved & Recent Tab**:
   - Displays only the filter bar and two side-by-side panels: **Saved & Bookmarked Patents** and **Recently Clicked Patents**, with every `Open Patent` action navigating directly to the **Patent** tab.

### Visual Identity & Theme

- **Aesthetic Direction**: Technical R&D Blueprint Lab — crisp white surfaces (`bg-white`), soft slate utility panels (`bg-slate-50`), 1px `border-slate-200` hairlines, and cobalt blue (`#2563EB`) focus/CTA states.
- **Typography & Metadata Discipline**: Monospace tabular numerals (`font-mono tabular-nums`) for patent publication numbers, TRL scores, figure indices, and PDF page counters; unboxed inline metadata separated by `·` dividers (zero static pill badges).
- **Single-Elevation & Balanced Rhythm**: Full-width stacked cards on the **Patent** tab (`max-w-[1400px]`) prevent cramped narrow columns for the brief, drawings, and PDF reader.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Exact Patent Registry Fetch + Full Dossier Synthesis**:
  - *Chosen Approach*: Extend the backend patent registry fetcher to extract official patent title and abstract metadata alongside figures, PDF URL, claims, and description, then feed that verified metadata into the existing patent analysis pipeline (`gemini-4-hydrogen`) when loading a new exact patent number.
  - *Why*: Guarantees the looked-up patent immediately populates not only the **Patent** tab (Brief, Figures, PDF, TRL) but also the **3D Blueprint Lab** (respecting the diagram guardrail) and **Strategic Matrix** with zero dead states.
  - *Alternatives Considered*: Returning only raw scraped HTML metadata without TRL or 3D/strategic analysis (would leave TRL blank and break navigation into 3D Blueprint Lab and Strategic Matrix).
- **Decision 2 — Strict Patent Publication Format Validation**:
  - *Chosen Approach*: Validate and normalize exact patent IDs (e.g., two-letter country/office prefix + digits + optional kind code such as `EP4215033A1`, `US11547052B2`, `WO2022101234A1`) and show a helpful inline format hint if an invalid string is submitted.
  - *Why*: Matches the user's choice of exact-patent-number lookup and prevents ambiguous keyword queries from hitting the registry lookup endpoint.
- **Decision 3 — Full-Width Stacked Layout on the Patent Tab**:
  - *Chosen Approach*: Promote **Patent Brief & Description** to a full-width top section (with TRL comparison and Abstract side-by-side inside it), followed by full-width **Original Patent Figures** and full-width **Original Patent PDF Specification**.
  - *Why*: Gives dense technical descriptions, wide engineering drawings, and full-page patent PDFs maximum horizontal legibility.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Top Navigation Bar                                                      │
│ [Discovery] · [Patent] · [3D Blueprint Lab] · [Strategic Matrix]        │
│ · [Saved & Recent]                                                      │
└───────────────────┬─────────────────────────────────────────┬───────────┘
                    │                                         │
                    ▼                                         ▼
┌───────────────────────────────────────────┐   ┌─────────────────────────┐
│ Patent Tab (Stacked Full-Width Flow)      │   │ Saved & Recent Tab      │
│                                           │   │                         │
│ ┌───────────────────────────────────────┐ │   │ ┌─────────────────────┐ │
│ │ Header + Exact Patent Number Search   │ │   │ │ Saved & Bookmarked  │ │
│ └──────────────────┬────────────────────┘ │   │ └─────────────────────┘ │
│                    ▼                      │   │ ┌─────────────────────┐ │
│ ┌───────────────────────────────────────┐ │   │ │ Recently Clicked    │ │
│ │ 1. Patent Brief & Description + TRL   │ │   │ └─────────────────────┘ │
│ └──────────────────┬────────────────────┘ │   │ (Tracked Dossiers       │
│                    ▼                      │   │  section removed)       │
│ ┌───────────────────────────────────────┐ │   └─────────────────────────┘
│ │ 2. Original Patent Figures (1..N)     │ │
│ └──────────────────┬────────────────────┘ │
│                    ▼                      │
│ ┌───────────────────────────────────────┐ │
│ │ 3. Original Patent PDF (Canvas/Text)  │ │
│ └──────────────────┬────────────────────┘ │
└────────────────────┼──────────────────────┘
                     │ POST Exact Patent Lookup
                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Express Backend API                                                     │
│                                                                         │
│ • Registry Metadata & Media Parser                                      │
│     ├─ Extracts official Title, Abstract, Assignee, Figures, PDF,       │
│     │  Claims & Description from Google Patents                         │
│     └─ Passes verified media + text into TRL / 3D / Strategic Analyzer  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Navigation State**: Top bar displays `Patent` for the active `'patent'` tab; **Saved & Recent** renders strictly `bookmarkedPatents` and `recentPatents` (removing the tracked dossiers section while keeping background dossier state synced for opening existing records cleanly).
- **Exact Lookup State**:
  - `patentSearchInput`: Controlled string in the **Patent** tab search box.
  - `isLookingUpPatent`: Boolean loading state disabling duplicate submissions and showing a spinner while fetching & analyzing a new patent number.
  - `lookupError`: Recoverable inline error banner for unrecognized patent formats or 404 registry responses.

### Interactive Component & State Mapping

- **Exact Patent Search Handler (`onLookupPatentByNumber`)**:
  - Normalizes the entered publication ID and checks loaded workspace dossiers first; if matched, activates that dossier and records it in **Recently Clicked Patents**.
  - Otherwise sends the exact patent ID to the backend lookup endpoint, which verifies the patent exists on Google Patents, extracts its official title, abstract, figures, PDF URL, claims, and description, runs NASA TRL + guardrail-aware 3D/strategic analysis, prepends the resulting dossier to workspace state, selects it in the **Patent** tab, and adds it to **Recently Clicked Patents**.
- **Saved & Recent Simplification**:
  - Removes the **Tracked Patent & Journal Dossiers** section and its unused props from **Saved & Recent**, updating button copy from `Open Patent Brief` to `Open Patent` for naming consistency.
