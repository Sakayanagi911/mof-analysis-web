import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  calculateCostAndEnergyLocal,
  calculateWug,
  calculateWuv,
  lookupPrecomputedCp,
  parseCifClient,
} from "../lib/economics.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(fs.readFileSync(path.join(__dirname, "parity_golden.json"), "utf8"));

function assertClose(actual, expected, label) {
  if (typeof expected === "boolean") {
    assert.equal(actual, expected, label);
    return;
  }
  const tol = Math.max(1e-5, Math.abs(expected) * 1e-5);
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected}, got ${actual}`);
}

test("TypeScript engine matches Python pipeline within 1e-5 across all golden cases", () => {
  for (const { input, expected } of golden) {
    const wug = calculateWug(input.density, input.gsa, input.vsa, input.vf, input.pv, input.lcd, input.pld);
    const wuv = calculateWuv(input.density, input.gsa, input.vsa, input.vf, input.pv, input.lcd, input.pld);
    assertClose(Math.max(0, wug), expected.gravimetric_h2, `${input.name}.gravimetric_h2`);
    assertClose(Math.max(0, wuv), expected.volumetric_h2, `${input.name}.volumetric_h2`);
    assert.equal(wug >= 5.5 && wuv >= 40.0, expected.doe_feasible, `${input.name}.doe_feasible`);

    const local = calculateCostAndEnergyLocal(input);
    for (const key of [
      "mof_cost",
      "storage_cost",
      "q_energy",
      "q_loss",
      "e_stirr",
      "e_tot",
      "econ_feasible",
      "cp_linker",
      "linker_mw",
      "e_sensible_solvent",
      "e_sensible_additive",
      "e_sensible_modulator",
      "e_sensible_metal",
      "e_sensible_linker",
      "e_sensible_total",
    ]) {
      assertClose(local[key], expected[key], `${input.name}.${key}`);
    }
  }
});

test("lookupPrecomputedCp returns null for unknown custom SMILES", () => {
  assert.equal(lookupPrecomputedCp("CCCCCC(=O)O", 85), null);
  assert.ok(lookupPrecomputedCp("O=C(O)c1ccc(cc1)C(=O)O", 120) !== null);
});

test("parseCifClient extracts cell params, formula, and atom count from test_hkust1.cif", () => {
  const cifPath = path.resolve(__dirname, "../../backend/test/fixtures/test_hkust1.cif");
  const cifText = fs.readFileSync(cifPath, "utf8");
  const parsed = parseCifClient(cifText);
  assert.equal(parsed.status, "success");
  assert.ok(parsed.cell_params.a > 0);
  assert.ok(parsed.structure_3d.atoms.length > 0);
  assert.ok(parsed.formula.length > 0);
});
