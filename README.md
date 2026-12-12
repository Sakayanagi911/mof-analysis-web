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

## Troubleshooting

- **`Database offline` / `SMILES mapping offline` in the browser console:** Make sure the FastAPI backend is running on `http://localhost:8000` (or verify that `NEXT_PUBLIC_API_URL` points to your reachable backend URL) before loading the frontend.
- **`ModuleNotFoundError: No module named 'ase'`:** Ensure `requirements.txt` (including `ase` and `rdkit`) is installed in the active Python environment used to launch `uvicorn`.
- **React hydration warnings caused by browser extensions (`bis_skin_checked`):** Certain privacy/VPN Chrome extensions inject `bis_skin_checked` attributes into the DOM prior to React hydration. The root layout includes pre-hydration cleanup and `suppressHydrationWarning`, and you can also test in an Incognito window if an extension continues modifying DOM nodes aggressively.

---

## License

Copyright © 2026 **TRIAXIS-MOF**. All rights reserved.
