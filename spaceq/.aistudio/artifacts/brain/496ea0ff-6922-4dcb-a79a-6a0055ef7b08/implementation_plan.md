# Dedicated Saved & Recent Tab + Streamlined Discovery Layout Plan

This plan separates **Tracked Patent & Journal Dossiers** from the Discovery workspace into a dedicated **Saved & Recent** tab (positioned as the final navigation tab) with distinct **Saved / Bookmarked** and **Recently Clicked** patent sections, while redesigning Discovery around a compact top search bar above full-width search results and adding bookmark toggles across search results, patent briefs, and the Saved & Recent list.

## User Review & Critical Decisions

> [!IMPORTANT]
> Confirmed product structure and interaction choices from clarification:

- **Confirmed Decision 1 — Tab Naming & Navigation Order**: Add **Saved & Recent** as the 5th and final navigation tab (`Discovery` · `Patent Brief` · `3D Blueprint Lab` · `Strategic Matrix` · `Saved & Recent`).
- **Confirmed Decision 2 — Discovery Layout Redesign**: Remove the Tracked Patent & Journal Dossiers list from Discovery and arrange Discovery as a compact horizontal search bar & filter strip at the top above full-width grounded search results.
- **Confirmed Decision 3 — Universal Bookmark Controls**: Allow users to toggle bookmark/save status directly on every live search result card, inside the Patent Brief header, and inside the Saved & Recent lists.

---

## 1. Overview & Core Concept

- **What It Does**: Declutters the Discovery experience into a focused full-width patent & academic literature search workbench, while giving researchers a dedicated **Saved & Recent** workspace tab containing:
  1. **Saved & Bookmarked Patents**: Explicitly bookmarked search results, patent briefs, and cloud-saved dossiers.
  2. **Recently Clicked Patents**: Automatic chronological history of patents opened or inspected during research sessions.
  3. **Tracked Reference & Workspace Dossiers**: Clear access to all active dossiers and reference benchmarks in one organized library.
- **Target Audience / Persona**: Agricultural R&D engineers, IP analysts, and technical leads screening multiple patent discoveries and revisiting shortlisted candidates across research sessions.
- **Key Value**: Full-width scanning of discovery results paired with instant zero-friction shortlisting (bookmarking) and automatic audit-trail recall of recently inspected patents.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Streamlined Discovery Search Flow**:
   - At the top of **Discovery**, a compact search workbench bar holds the target agricultural equipment input, live assigned **NASA TRL** meter, expandable/inline breakthrough priority toggles, earliest year filter, source checkboxes (Patents / Academic Journals), 3D diagram guardrail toggle, and the **Find Grounded Breakthroughs** button.
   - Directly below, **Live Search Grounding Results** expand across the full container width (`max-w-[1400px]`), displaying each match's source metadata, verified diagram count marker, **NASA TRL** rating, abstract, key breakthrough, operational relevance, source links, a **Bookmark / Saved** toggle button, and **Generate 3D Render & Risk Audit**.
2. **Bookmarking & Recent Tracking Flow**:
   - Clicking **Bookmark** on a search result immediately saves it into **Saved / Bookmarked Patents** (showing active cobalt highlight + `Saved` label) without forcing an immediate 3D generation wait.
   - Clicking any patent to open its brief—whether from **Generate 3D Render & Risk Audit**, switching dossiers in **Patent Brief**, or opening an item in **Saved & Recent**—records a timestamped entry in **Recently Clicked Patents** ordered most-recent first.
   - Inside **Patent Brief**, a **Bookmark** button in the header lets researchers shortlist or remove the active patent right while inspecting Figure 1..N, the PDF specification, and TRL comparison.
3. **Saved & Recent Tab Flow**:
   - Opens to two clear, structured sections separated by whitespace and subtle hairlines:
     - **Section A — Saved & Bookmarked Patents** (with item count, quick filter/search if needed, patent ID, NASA TRL readout, diagram availability marker, baseline equipment, bookmark toggle to remove, and `Open Patent Brief` / `Synthesize & Open` action).
     - **Section B — Recently Clicked Patents** (chronological list showing when clicked, TRL readout, diagram marker, `Bookmark` toggle, and `Open Patent Brief` action, plus an optional `Clear Recent` action).
   - Also surfaces the workspace's active reference benchmarks and cloud-synced dossiers cleanly within the tab so no previously tracked dossiers are lost.

### Visual Identity & Theme

- **Aesthetic Direction**: Technical R&D Blueprint Lab — crisp white surfaces (`bg-white`), cool slate ground (`bg-slate-50`), 1px `border-slate-200` dividers, and high-intent cobalt blue (`#2563EB`) focal actions.
- **Zero-Pill & Single-Elevation Discipline**: All patent identifiers, NASA TRL readouts, diagram counts (`6 Diagrams` / `No Diagrams`), and timestamps remain unboxed inline typography separated by `·` dividers using `font-mono tabular-nums`, with single-level card borders and zero thick left accent stripes.
- **Balanced Grid & Density**: The top Discovery search bar organizes inputs in a clean multi-column grid with collapsible/compact priority chips so full-width search results appear prominently above the fold on 1440px desktop viewports.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Client Persistence + Cloud Dossier Sync Without Breaking Firestore Rules**:
  - *Chosen Approach*: Persist user bookmarks (`saved_patents`) and recent click history (`recent_patents`) locally in browser storage keyed cleanly by patent identifier/dossier ID, while automatically surfacing any dossiers saved to the user's Google Firestore workspace in the **Saved & Bookmarked** list.
  - *Why*: Allows instant, zero-latency bookmarking of un-analyzed search results (which don't yet have 3D blueprints or risk matrices) for both signed-out and signed-in users without triggering Firestore document write quota spikes on every click or requiring schema changes to locked security rules.
  - *Alternatives Considered*: Writing every bookmark toggle and click event to a new Firestore collection (adds latency, requires auth before clicking, and consumes Firestore write units on trivial click history).
- **Decision 2 — Unifying Search Candidates & Analyzed Dossiers in Saved & Recent**:
  - *Chosen Approach*: Represent saved and recent entries with a normalized entry model referencing either an existing analyzed dossier ID or a snapshot of the search candidate, so clicking `Open Patent Brief` immediately opens existing dossiers or triggers patent analysis seamlessly for search-only bookmarks.
  - *Why*: Users expect clicking Bookmark on a search card to save it immediately and let them inspect it later from **Saved & Recent** with one click.
  - *Alternatives Considered*: Only allowing bookmarks on already-analyzed dossiers (forces a slow AI synthesis wait before bookmarking).
- **Decision 3 — Compact Top Bar Search Form on Discovery**:
  - *Chosen Approach*: Place equipment input, live NASA TRL meter, and primary search CTA on the main row, paired with compact inline filter controls (priorities, year, source types, diagram guardrail, and optional prompt) directly below inside the unified top search panel.
  - *Why*: Eliminates narrow side-column squeezing and gives grounded search results, TRL meters, and breakthrough comparisons generous horizontal reading room.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Workspace Navigation Bar (5 Tabs)                                          │
│ [Discovery] · [Patent Brief] · [3D Blueprint Lab] · [Strategic Matrix]     │
│ · [Saved & Recent]                                                         │
└───────┬──────────────────┬──────────────────────────────────────┬──────────┘
        │                  │                                      │
        ▼                  ▼                                      ▼
┌───────────────┐  ┌──────────────────┐  ┌───────────────────────────────────┐
│ Discovery     │  │ Patent Brief     │  │ Saved & Recent Tab                │
│               │  │                  │  │                                   │
│ • Compact Top │  │ • Bookmark Btn   │  │ • Saved & Bookmarked Patents      │
│   Search Bar  │  │ • Figures 1..N   │  │   (Bookmarks + Cloud Dossiers)    │
│ • Full-Width  │  │ • Canvas PDF     │  │                                   │
│   Results +   │  │ • NASA TRL Panel │  │ • Recently Clicked Patents        │
│   Bookmarks   │  │                  │  │   (Auto-tracked click history)    │
└───────┬───────┘  └────────┬─────────┘  └──────────────────┬────────────────┘
        │                   │                               │
        └───────────────────┼───────────────────────────────┘
                            ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ Unified Workspace Patent State & Persistence Layer                         │
│                                                                            │
│ • Dossiers State (Starter Benchmarks + Session Audits + Firestore Sync)    │
│ • Bookmarked Patents Store (Toggle from Results, Patent Brief, & Library)  │
│ • Recent Click History Store (Updated on Dossier Open / Result Inspection) │
└────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Bookmark & Recent Item Model**:
  - `key`: Normalized patent key (normalized patent publication number or dossier ID so the same patent isn't duplicated between a search result and its analyzed dossier).
  - `dossierId?`: Linked dossier ID if already analyzed or starter benchmark.
  - `candidate?`: Snapshot of search candidate metadata (`title`, `identifier`, `sourceType`, `publicationYear`, `assigneeOrInstitution`, `abstract`, `operationalRelevance`, `keyBreakthrough`, `sourceUrls`, `hasDiagrams`, `diagramCount`, `trlLevel`, `trlLabel`, `trlRationale`, `baselineEquipment`) when bookmarked/clicked from discovery before full 3D synthesis.
  - `clickedAt` / `savedAt`: ISO timestamps for ordering recent clicks and saved entries.
- **State Initialization**: Hydrated cleanly from `localStorage` on mount (guarded with `try/catch` schema validation) and synchronized whenever cloud-saved Firestore dossiers load after sign-in.

### Interactive Component & State Mapping

- **Bookmark Toggle Handler (`onToggleBookmark`)**:
  - Wired to every `DiscoveryCandidate` card on **Discovery**, the header button in **Patent Brief**, and every row in **Saved & Recent**.
  - Adds/removes the normalized patent key in `bookmarkedPatents` state and updates local storage immediately.
- **Recent Click Recording Handler (`onRecordRecent` / `onSelectDossier`)**:
  - Fires whenever the user opens a dossier from **Saved & Recent**, switches patents in **Patent Brief**, or clicks **Generate 3D Render & Risk Audit** on **Discovery**, prepending the patent key to `recentPatents` (deduplicated, capped cleanly at 20 recent entries).
- **Open From Saved & Recent Handler (`onOpenSavedOrRecent`)**:
  - If a matching `PatentDossier` exists (by `dossierId` or matching normalized `patentNumber`), selects that dossier and navigates directly to **Patent Brief**.
  - If the item is a bookmarked search candidate not yet analyzed into a dossier, runs the patent analysis flow with loading state on that row and opens **Patent Brief** once ready.
