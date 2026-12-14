"""Build-time generator: syncs static DB, precomputes Joback/RF Cp curves, and exports Python parity golden cases."""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from services.cost_analysis import (
    calculate_energy,
    calculate_mof_cost,
    calculate_storage_cost,
    get_corrected_linker_mw,
    get_hybrid_cp_correction,
    get_uptake_data,
    load_price_database,
)
from services.joback import JOBACK_CP_GROUPS, count_joback_groups_no_overlap
from services.whitebox_model import calculate_wug, calculate_wuv

VERIFIED_CP_MAP = {
    "C(=O)(O)C1=CC=C(C=C1)C=1C=NC=C(C1)C1=CC=C(C=C1)C(=O)O": 364.47,
    "C(=O)(O)C1=CC=C(C=C1)C=1C(=NC(=C(N1)C1=CC=C(C=C1)C(=O)O)C1=CC=C(C=C1)C(=O)O)C1=CC=C(C(=O)O)C=C1": 586.17,
    "S1C(=CC=C1C(=O)O)C(=O)O": 181.99,
    "C(=O)O": 41.29,
    "C(#CC=1C=C(C=C(C(=O)O)C1)C(=O)O)C=1C=C(C=C(C(=O)O)C1)C(=O)O": 345.59,
    "CC(C)c1ccc(cc1)C(=O)O": 86.70,
    "Cc1ccc(cc1)C(=O)O": 86.26,
    "O=C(O)c1ccc(cc1)C(=O)O": 147.90,
}


def compute_joback_poly(smiles: str):
    counts = count_joback_groups_no_overlap(smiles)
    if not counts:
        return None
    a = b = c = d = 0.0
    for g, n in counts.items():
        if g in JOBACK_CP_GROUPS and n > 0:
            grp = JOBACK_CP_GROUPS[g]
            a += n * (grp["a"] - 37.93)
            b += n * (grp["b"] + 0.210)
            c += n * (grp["c"] - 3.91e-04)
            d += n * (grp["d"] + 2.06e-07)
    return [a, b, c, d]


def run_python_pipeline(case: dict) -> dict:
    vf = float(case["vf"])
    valid_vf = vf / 100.0 if vf > 1.0 else vf
    wug = calculate_wug(
        density=case["density"],
        GSA=case["gsa"],
        VSA=case["vsa"],
        VF=valid_vf,
        PV=case["pv"],
        LCD=case["lcd"],
        PLD=case["pld"],
    )
    wuv = calculate_wuv(
        density=case["density"],
        GSA=case["gsa"],
        VSA=case["vsa"],
        VF=valid_vf,
        PV=case["pv"],
        LCD=case["lcd"],
        PLD=case["pld"],
    )

    uptake_data = get_uptake_data()
    smiles = case["smiles"].strip()
    if smiles in uptake_data:
        grav = uptake_data[smiles].get("gravimetric_wc_percent", wug)
        vol = uptake_data[smiles].get("volumetric_wc_g_per_l", wuv)
    else:
        grav = wug
        vol = wuv

    cost_res = calculate_mof_cost(
        metal_name=case["metal_name"],
        linker_smiles=smiles,
        metal_mass_mg=case["metal_mass"],
        linker_mass_mg=case["linker_mass"],
        product_mass_mg=case["product_mass"],
        solvent_name=case["solvent_name"],
        solvent_volume_ml=case["solvent_volume"],
        additive_name=case["additive_name"],
        additive_volume_ml=case["additive_volume"],
        modulator_name=case["modulator_name"],
        modulator_volume_ml=case["modulator_volume"],
    )
    mof_cost = cost_res["mof_cost_usd_per_kg"]
    storage_cost = calculate_storage_cost(mof_cost, grav)
    energy = calculate_energy(
        smiles=smiles,
        temperature_c=case["temperature"],
        reaction_time_h=case["reaction_time"],
        linker_mass_mg=case["linker_mass"],
        metal_mass_mg=case["metal_mass"],
        solvent_name=case["solvent_name"],
        solvent_volume_ml=case["solvent_volume"],
        additive_name=case["additive_name"],
        additive_volume_ml=case["additive_volume"],
        modulator_name=case["modulator_name"],
        modulator_volume_ml=case["modulator_volume"],
        modulator_concentration=case["modulator_concentration"],
        metal_name=case["metal_name"],
        volumetric_wc=vol,
        gravimetric_wc=grav,
        product_mass_mg=case["product_mass"],
        energy_scale_factor=1.0,
    )
    econ_feasible = (
        mof_cost <= 30.0
        and storage_cost <= 300.0
        and case["reaction_time"] <= 48.0
        and case["temperature"] <= 180.0
    )
    return {
        "gravimetric_h2": max(0.0, wug),
        "volumetric_h2": max(0.0, wuv),
        "doe_feasible": wug >= 5.5 and wuv >= 40.0,
        "mof_cost": mof_cost,
        "storage_cost": storage_cost,
        "q_energy": energy["q_energy_mj"],
        "q_loss": energy["q_loss_mj"],
        "e_stirr": energy["e_stirr_mj"],
        "e_tot": energy["e_total_mj"],
        "econ_feasible": econ_feasible,
        "cp_linker": energy["cp_value"],
        "linker_mw": energy["linker_mw"],
        "e_sensible_solvent": energy["e_sensible_solvent_j"],
        "e_sensible_additive": energy["e_sensible_additive_j"],
        "e_sensible_modulator": energy["e_sensible_modulator_j"],
        "e_sensible_metal": energy["e_sensible_metal_j"],
        "e_sensible_linker": energy["e_sensible_linker_j"],
        "e_sensible_total": energy["e_sensible_total_j"],
    }


def main():
    db = load_price_database()
    frontend_data_dir = ROOT / "frontend" / "data"
    frontend_data_dir.mkdir(parents=True, exist_ok=True)
    (frontend_data_dir / "price_database.json").write_text(
        json.dumps(db, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    all_smiles = (
        set(db.get("smiles_mapping", {}).get("mapping", {}).keys())
        | set(db.get("uptake_data", {}).keys())
        | set(VERIFIED_CP_MAP.keys())
    )
    precomputed = {}
    for raw_smiles in sorted(all_smiles):
        s = raw_smiles.strip()
        if not s:
            continue
        mw = float(get_corrected_linker_mw(s))
        if s in VERIFIED_CP_MAP:
            precomputed[s] = {
                "verified_cp": VERIFIED_CP_MAP[s],
                "joback_poly": None,
                "delta_cp": 0.0,
                "mw": mw,
            }
        else:
            hyb = get_hybrid_cp_correction(s, 85.0)
            precomputed[s] = {
                "verified_cp": None,
                "joback_poly": compute_joback_poly(s),
                "delta_cp": float(hyb["delta_cp_student"]),
                "mw": mw,
            }

    (frontend_data_dir / "precomputed_cp.json").write_text(
        json.dumps(precomputed, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # Golden parity cases covering Top 5 MOFs + varied synthesis conditions
    sample_catalog_smiles = next(
        s for s in sorted(db.get("smiles_mapping", {}).get("mapping", {}).keys()) if s not in VERIFIED_CP_MAP
    )
    golden_cases = [
        {
            "name": "FATQID",
            "pv": 1.32, "gsa": 3553, "vsa": 2156, "lcd": 11.53, "pld": 8.55, "vf": 0.8, "density": 0.61,
            "metal_name": "CuSO₄·5H₂O", "metal_mass": 8.0, "linker_mass": 5.0, "product_mass": 9.12,
            "smiles": "C(=O)(O)C1=CC=C(C=C1)C=1C=NC=C(C1)C1=CC=C(C=C1)C(=O)O",
            "solvent_name": "DMF", "solvent_volume": 2.0, "additive_name": "-", "additive_volume": 0.0,
            "modulator_name": "HNO3", "modulator_volume": 0.05, "modulator_concentration": 4.44,
            "reaction_time": 24.0, "temperature": 85.0,
        },
        {
            "name": "NAWXER",
            "pv": 1.45, "gsa": 3800, "vsa": 1900, "lcd": 13.0, "pld": 7.2, "vf": 78.0, "density": 0.58,
            "metal_name": "Cu(NO3)2·3H2O", "metal_mass": 12.0, "linker_mass": 4.0, "product_mass": 10.0,
            "smiles": "C(=O)(O)C1=CC=C(C=C1)C=1C(=NC(=C(N1)C1=CC=C(C=C1)C(=O)O)C1=CC=C(C=C1)C(=O)O)C1=CC=C(C(=O)O)C=C1",
            "solvent_name": "DMF", "solvent_volume": 3.0, "additive_name": "Ethanol", "additive_volume": 1.0,
            "modulator_name": "HCl", "modulator_volume": 0.1, "modulator_concentration": 37.0,
            "reaction_time": 18.0, "temperature": 120.0,
        },
        {
            "name": "VOLPET",
            "pv": 0.9, "gsa": 2100, "vsa": 1600, "lcd": 9.2, "pld": 5.8, "vf": 0.62, "density": 0.92,
            "metal_name": "Zn(NO3)2·6H2O", "metal_mass": 40.0, "linker_mass": 52.0, "product_mass": 60.0,
            "smiles": "S1C(=CC=C1C(=O)O)C(=O)O",
            "solvent_name": "H2O", "solvent_volume": 5.0, "additive_name": "-", "additive_volume": 0.0,
            "modulator_name": "-", "modulator_volume": 0.0, "modulator_concentration": 100.0,
            "reaction_time": 12.0, "temperature": 120.0,
        },
        {
            "name": "YAVWUQ_small_linker",
            "pv": 0.65, "gsa": 1400, "vsa": 1250, "lcd": 7.0, "pld": 4.5, "vf": 0.51, "density": 1.15,
            "metal_name": "CuSO4.5H2O", "metal_mass": 15.0, "linker_mass": 5.0, "product_mass": 12.0,
            "smiles": "C(=O)O",
            "solvent_name": "MeOH", "solvent_volume": 4.0, "additive_name": "DMSO", "additive_volume": 0.5,
            "modulator_name": "AcOH", "modulator_volume": 0.2, "modulator_concentration": 50.0,
            "reaction_time": 48.0, "temperature": 70.0,
        },
        {
            "name": "YUGLES_low_temp",
            "pv": 1.6, "gsa": 4200, "vsa": 2050, "lcd": 14.2, "pld": 9.1, "vf": 0.82, "density": 0.52,
            "metal_name": "Cu(NO3)2·2.5H2O", "metal_mass": 10.0, "linker_mass": 5.0, "product_mass": 0.0,
            "smiles": "C(#CC=1C=C(C=C(C(=O)O)C1)C(=O)O)C=1C=C(C=C(C(=O)O)C1)C(=O)O",
            "solvent_name": "DMF", "solvent_volume": 2.5, "additive_name": "-", "additive_volume": 0.0,
            "modulator_name": "TEA", "modulator_volume": 0.05, "modulator_concentration": 100.0,
            "reaction_time": 6.0, "temperature": 20.0,
        },
        {
            "name": "Catalog_Joback_RF_160C",
            "pv": 1.1, "gsa": 2600, "vsa": 1750, "lcd": 10.5, "pld": 6.4, "vf": 0.68, "density": 0.79,
            "metal_name": "Zn(NO3)2·6H2O", "metal_mass": 25.0, "linker_mass": 15.0, "product_mass": 20.0,
            "smiles": sample_catalog_smiles,
            "solvent_name": "DEF", "solvent_volume": 3.5, "additive_name": "NMP", "additive_volume": 0.8,
            "modulator_name": "HNO3", "modulator_volume": 0.1, "modulator_concentration": 65.0,
            "reaction_time": 36.0, "temperature": 160.0,
        },
    ]

    golden = [{"input": c, "expected": run_python_pipeline(c)} for c in golden_cases]
    tests_dir = ROOT / "frontend" / "tests"
    tests_dir.mkdir(parents=True, exist_ok=True)
    (tests_dir / "parity_golden.json").write_text(
        json.dumps(golden, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Generated price_database.json, precomputed_cp.json ({len(precomputed)} SMILES), and {len(golden)} parity cases.")


if __name__ == "__main__":
    main()
