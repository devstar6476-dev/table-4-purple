# Team 4 Purple — Unified Patent & R&D Intelligence Suite

Unified full-stack application combining our three hackathon PR workspaces into a single Express + Vite + React 19 + Three.js application with a top-level workspace switcher:

1. **Safety Pattern Explorer** (`?workspace=safety`)
   - 4-pool parallel global patent & open-literature discovery
   - Autonomous **Daily Watch** briefing channels & gap-closure alerts
   - Interactive **3D CAD Cutaway Studio** (X/Y/Z slicing, explode view, GLB/PNG export) & side-by-side official patent plates
   - Interactive **Equation Explorer** & one-click **PowerPoint (`.pptx`)** deck export

2. **AgriScope R&D / CymruAgri** (`?workspace=agriq`)
   - Agricultural & mechanical equipment patent discovery & academic journal tracking
   - Interactive **3D Annotated Blueprint Lab** & AI photorealistic prototype rendering
   - Official **NASA TRL (1–9)** readiness grading & inline PDF patent viewer
   - Competitive intelligence & geopolitical risk strategic matrix

3. **PatentLedger** (`?workspace=patentledger`)
   - Multi-registry national & international patent portfolio search across **UK IPO (`GB`), USPTO (`US`), EPO Espacenet (`EP`), WIPO PATENTSCOPE (`WO`), JPO, DPMA, CNIPA, CIPO, IP Australia**, and **Google Cloud BigQuery (`patents-public-data`)**
   - Technological portfolio coherence assessment & chronological submission timeline plot
   - Cross-border corporate alias, subsidiary & inventor name variant resolution
   - Direct official patent office deep-links & CSV/print report export

---

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (copy `.env.example` to `.env` and add your `GEMINI_API_KEY`):
   ```bash
   cp .env.example .env
   ```
3. Run the unified dev server (Express API + Vite HMR):
   ```bash
   npm run dev
   ```
   Open `http://localhost:8080`.

---

## Production Build & Cloud Run Deployment

Build the production frontend bundle and start the Express server (listens on `PORT`, defaulting to `8080`):

```bash
npm run build
npm start
```

A multi-stage `Dockerfile` is included at the repository root for direct deployment to **Google Cloud Run** (inject `GEMINI_API_KEY` via **Google Cloud Secret Manager**).
