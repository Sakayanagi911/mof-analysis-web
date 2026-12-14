from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import hmac, json, os
import uvicorn

# Import routers sesuai struktur folder kamu
from routers import analysis, visualization, structure, jobs

app = FastAPI(title="MOF Analysis API")

@app.middleware("http")
async def verify_gateway_secret(request: Request, call_next):
    expected = os.getenv("GATEWAY_SECRET", "")
    if expected and request.method != "OPTIONS" and request.url.path not in ("/", "/health"):
        provided = request.headers.get("X-Gateway-Secret", "")
        if not hmac.compare_digest(provided, expected):
            return JSONResponse(status_code=403, content={"detail": "Forbidden"})
    return await call_next(request)

raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
allowed_origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

# Configure CORS (added after custom middleware so CORS headers wrap error responses too)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=allowed_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(analysis.router, tags=["Analysis"])
app.include_router(visualization.router, prefix="/visualize", tags=["Visualization"])
app.include_router(structure.router, tags=["Structure"])
app.include_router(jobs.router, tags=["Jobs"])

@app.get("/")
async def root():
    return {"message": "MOF Analysis API is running", "version": "1.0.0"}

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)

@app.get("/get-prices")
async def get_prices():
    file_path = os.path.join("data", "price_database.json")
    try:
        # Tambahkan encoding="utf-8" di sini
        with open(file_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"error": "File not found", "metals": {}, "solvents": {}}
    except Exception as e:
        return {"error": str(e), "metals": {}, "solvents": {}}

@app.get("/get-smiles-mapping")
async def get_smiles_mapping():
    """
    Endpoint untuk mendapatkan SMILES to Linker Name mapping
    Sekarang sudah digabung dalam price_database.json
    """
    file_path = os.path.join("data", "price_database.json")
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            smiles_data = data.get("smiles_mapping", {})
            return {
                "description": smiles_data.get("description", ""),
                "total_entries": smiles_data.get("total_entries", 0),
                "mapping": smiles_data.get("mapping", {})
            }
    except FileNotFoundError:
        return {"error": "Database file not found", "mapping": {}}
    except Exception as e:
        return {"error": str(e), "mapping": {}}

@app.get("/get-modulator-concentration")
async def get_modulator_concentration():
    """
    Endpoint untuk mendapatkan SMILES to Modulator Concentration mapping
    Hanya untuk Top 5 MOFs, komponen lain selalu 100%
    """
    from services.cost_analysis import get_modulator_concentration_data
    try:
        concentration_data = get_modulator_concentration_data()
        return {
            "status": "success",
            "mapping": concentration_data,
            "description": "Modulator concentration mapping for Top 5 MOFs"
        }
    except Exception as e:
        return {"error": str(e), "mapping": {}}