# TRIAXIS-MOF — Insightful MOF Screener

**TRIAXIS-MOF** (*Triple-Modality Analytics for Explainable, Integrated Screening of Metal–Organic Frameworks*) is a full-stack web platform for screening and evaluating Metal–Organic Framework (MOF) candidates for industrial hydrogen storage applications.

It unifies **interpretable white-box ML performance prediction**, **techno-economic and synthesis energy evaluation**, and **quantum-level structural validation (xTB)** with interactive 3D molecular visualization in a single workspace.

---

## Core Analytical Pillars

1. **White-Box ML — Hydrogen Storage Capacity**
   - Real-time calculation of gravimetric working uptake ($\text{wt\%}$) and volumetric working uptake ($\text{g/L}$) directly from seven geometric pore descriptors: Gravimetric ASA, Volumetric ASA, Pore Volume, Crystal Density, LCD, PLD, and Void Fraction.
   - Automatic DOE target screening ($\ge 5.5\text{ wt\%}$ gravimetric and $\ge 40\text{ g/L}$ volumetric).

2. **Techno-Economic & Synthesis Energy Evaluation**
   - Searchable chemical precursor databases (solvents, additives, modulators, metal salts, and SMILES-indexed organic linkers with CAS numbers and pricing).
   - Computes MOF production cost ($\text{USD/kg}$), hydrogen storage cost ($\text{USD/kg H}_2$), Joback group-contribution heat capacity ($C_p$), component-wise sensible energy breakdown, and total synthesis thermal energy ($Q_{\text{heat}}$, $Q_{\text{loss}}$, $E_{\text{stirr}}$, $E_{\text{tot}}$).

3. **Quantum Structural Validation (xTB) & 3D Visualization**
   - Supports drag-and-drop upload of **Free Linker (`.xyz`)** and **Embedded Linker (`.xyz`)** coordinates to compute conformational energy ($\Delta E = E_{\text{embedded}} - E_{\text{free}}$), RMSD alignment, mean bond-length deviation ($\text{ME } \Delta\text{Length}$), and mean bond-angle deviation ($\text{ME } \Delta\text{Angle}$).
   - Interactive **3Dmol.js** distortion viewer with **Side-by-Side** and **Overlay** modes, Viridis atom-wise displacement ($\Delta r$) color mapping, and 3D unit-cell rendering for `.cif` crystal structures.

---

## Screening Thresholds

| Criterion | Metric | Target / Feasibility Rule |
| :--- | :--- | :--- |
| **DOE Hydrogen Storage** | Gravimetric Working Uptake | $\ge 5.5\text{ wt\%}$ |
| **DOE Hydrogen Storage** | Volumetric Working Uptake | $\ge 40.0\text{ g/L}$ |
| **Economic Viability** | MOF Production Cost | $\le 30.0\text{ USD/kg}$ |
| **Economic Viability** | Hydrogen Storage Cost | $\le 300.0\text{ USD/kg H}_2$ |
| **Structural Alignment** | RMSD Final | $\le 0.7\text{ Å}$ (good alignment) |
| **Conformational Stability** | $\Delta E_{\text{conformational}}$ | $\le 50$ Very Stable · $\le 85$ Stable · $\le 250$ Less Stable · $> 250$ Unstable ($\text{kcal/mol}$) |

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Radix UI), Lucide Icons, 3Dmol.js, Google Fonts (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`)
- **Backend:** FastAPI, Uvicorn, Pydantic, RDKit, ASE (Atomic Simulation Environment), NumPy, xTB

---

## Project Structure

```text
mof-analysis-web/
├── frontend/                     # Next.js web application
│   ├── app/
│   │   ├── globals.css           # Theme tokens, typography, and surface utilities
│   │   ├── layout.tsx            # Root layout, Google Fonts, 3Dmol.js loader
│   │   └── page.tsx              # Main TRIAXIS-MOF screening workbench
│   ├── components/
│   │   ├── LinkerStructureViewer.tsx  # 3D linker viewer (Side-by-Side, Overlay & single-structure)
│   │   ├── MOF3DViewer.tsx            # Interactive CIF unit-cell 3D viewer
│   │   └── ui/                        # Reusable shadcn/ui primitives
│   └── public/
│       └── triaxismof.svg        # Brand logo
├── backend/                      # FastAPI computational backend
│   ├── main.py                   # FastAPI entrypoint & price/SMILES endpoints
│   ├── routers/
│   │   ├── analysis.py           # /analyze unified screening pipeline
│   │   ├── structure.py          # xTB & CIF 3D structure endpoints
│   │   └── visualization.py      # Visualization endpoints
│   ├── services/                 # White-box ML, Joback Cp, cost, xTB runner, parsers
│   ├── data/                     # Price & SMILES chemical databases
│   ├── requirements.txt          # Core backend dependencies
│   └── requirements_xtb.txt      # Additional chemistry & xTB notes
└── README.md
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.10+ (with `pip` or Conda)
- **xTB** binary installed and available on `PATH` (optional, required for full quantum conformational energy calculations — see [grimme-lab/xtb](https://github.com/grimme-lab/xtb))

### 1. Start the Backend API (Port `8000`)

```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Once running, the API is available at `http://127.0.0.1:8000` (interactive OpenAPI docs at `http://127.0.0.1:8000/docs`).

### 2. Start the Frontend Web App (Port `3000`)

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

### 3. Environment Variables (Optional)

By default, the frontend sends API requests to `http://localhost:8000`. To point the frontend at a custom or deployed FastAPI backend (for example on Vercel or in `frontend/.env.local`), set:

```bash
NEXT_PUBLIC_API_URL=https://your-backend-url.example.com
```

> **Note:** `NEXT_PUBLIC_API_BASE_URL` is also supported as a fallback if `NEXT_PUBLIC_API_URL` is not set.

---

## API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | API health check |
| `GET` | `/get-prices` | Returns chemical pricing lists for metals, solvents, additives, and modulators |
| `GET` | `/get-smiles-mapping` | Returns SMILES-to-linker metadata mapping (names, CAS, prices) |
| `GET` | `/get-modulator-concentration` | Returns modulator concentration reference mapping |
| `POST` | `/analyze` | Unified screening endpoint for economic, synthesis energy, and structure analysis |
| `POST` | `/api/structure` | Parses a `.cif` structure, separates SBU/linker atoms, and prepares 3D data |
| `POST` | `/api/structure/3d-view` | Returns raw CIF content, cell parameters, formula, and 3D coordinates |
| `POST` | `/api/structure/conformational-energy` | Computes conformational energy from a single embedded linker `.xyz` file |
| `POST` | `/api/structure/xtb-analysis` | Runs full xTB comparison between free and embedded linker `.xyz` files |

---

## Load-Balanced Architecture (`triaxismof.id`, No-CC Pool)

To keep the platform responsive when individual free-tier backends sleep or go down:

- **Tier 1 (Browser / 0 ms):** Static chemical catalog (`frontend/data/price_database.json`), precomputed Joback/RF $C_p$ curves (`frontend/data/precomputed_cp.json`), White-Box ML, Cost/Energy equations (`frontend/lib/economics.ts`), and `.cif` 3D parsing run locally in Next.js.
- **Tier 2 (Cloudflare Workers Gateway — `gateway/`):** Serves `https://api.triaxismof.id` with capability-aware failover (`xtb` vs `cp`), KV circuit breaker (writes only on state transition), SHA-256 Edge result caching, 2 MB upload cap, `/warmup` pre-warming, and 20-minute Cron health probes.
- **Tier 3 (Backend Pool — `backend/`):** Universal memory-tuned Docker image (`backend/Dockerfile`, built via `.github/workflows/docker-backend.yml`) with async `POST /api/jobs/xtb` + `GET /api/jobs/{job_id}` polling and `POST /api/cp-estimate` for custom SMILES.

### Monorepo Additions

- `gateway/` — Cloudflare Workers TypeScript load balancer (`src/index.ts`, `wrangler.toml`, `test.mjs`)
- `frontend/lib/economics.ts` & `frontend/lib/apiClient.ts` — Tier-1 offline engine + async xTB gateway client
- `scripts/generate_frontend_data.py` — Syncs static data, precomputes $C_p$, and exports Python parity cases (`frontend/tests/parity.test.mjs`)

### Local Development (Gateway + Frontend + Backend)

1. **Backend (`8000`):** `cd backend && uvicorn main:app --host 127.0.0.1 --port 8000`
2. **Gateway (`8787`):** `cd gateway && npm install && npm run dev`
3. **Frontend (`3000`):** `cd frontend && npm install && npm run dev` (`NEXT_PUBLIC_API_URL=http://localhost:8787`)

### Production Deploy (`triaxismof.id`, Rp0/month Server Pool)

1. **No-CC Backend Nodes:**
   - **Render Free (Docker):** Connect repo with root `backend/` (uses `backend/Dockerfile`, `MAX_CONCURRENT_XTB=1`).
   - **Koyeb Free (Docker):** Pull `ghcr.io/<owner>/mof-analysis-backend:latest` directly (`PORT=8000`).
   - **Hugging Face Spaces (optional if Docker Space eligible):** Deploy `backend/Dockerfile` with `PORT=7860`.
   - **PythonAnywhere Free (Tier-3 `cp`-only fallback):** Single official account only; set `capabilities: ["cp"]` in `BACKEND_NODES`.
   - Set shared secrets on every backend node: `GATEWAY_SECRET`, `ALLOWED_ORIGINS=https://triaxismof.id,https://www.triaxismof.id,https://mof-analysis-web.vercel.app`, `MAX_CONCURRENT_XTB=1`.
2. **Cloudflare Worker (`api.triaxismof.id`):**
   - Point `triaxismof.id` DNS to Cloudflare Free.
   - `cd gateway && npx wrangler kv namespace create LB_STATE` -> paste ID into `gateway/wrangler.toml`.
   - Update `BACKEND_NODES` URLs in `gateway/wrangler.toml`, run `npx wrangler secret put GATEWAY_SECRET`, then `npm run deploy`.
3. **Vercel Frontend (`triaxismof.id`):**
   - Add custom domain `triaxismof.id` in Vercel + DNS records in Cloudflare.
   - Set `NEXT_PUBLIC_API_URL=https://api.triaxismof.id` and redeploy.

---

## Troubleshooting

- **`Database offline` / `SMILES mapping offline` in the browser console:** Make sure the FastAPI backend is running on `http://localhost:8000` (or verify that `NEXT_PUBLIC_API_URL` points to your reachable backend URL) before loading the frontend.
- **`ModuleNotFoundError: No module named 'ase'`:** Ensure `requirements.txt` (including `ase` and `rdkit`) is installed in the active Python environment used to launch `uvicorn`.
- **React hydration warnings caused by browser extensions (`bis_skin_checked`):** Certain privacy/VPN Chrome extensions inject `bis_skin_checked` attributes into the DOM prior to React hydration. The root layout includes pre-hydration cleanup and `suppressHydrationWarning`, and you can also test in an Incognito window if an extension continues modifying DOM nodes aggressively.

---

## License

Copyright © 2026 **TRIAXIS-MOF**. All rights reserved.
