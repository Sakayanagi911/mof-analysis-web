import priceDbData from "../data/price_database.json" with { type: "json" };
import precomputedCpData from "../data/precomputed_cp.json" with { type: "json" };

export interface PriceEntry {
  price_eur_per_ml?: number;
  price_eur_per_g?: number;
}

export interface SmilesEntry {
  linker_name?: string;
  name1?: string;
  price_eur_per_g?: number | null;
}

export interface PriceDatabase {
  eur_to_usd: number;
  metals: Record<string, PriceEntry>;
  solvents: Record<string, PriceEntry>;
  additives: Record<string, PriceEntry>;
  modulators: Record<string, PriceEntry>;
  smiles_mapping: { mapping: Record<string, SmilesEntry> };
  uptake_data: Record<string, { gravimetric_wc_percent?: number; volumetric_wc_g_per_l?: number }>;
  top5_mofs?: Record<string, unknown>;
}

interface PrecomputedCpEntry {
  verified_cp: number | null;
  joback_poly: [number, number, number, number] | null;
  delta_cp: number;
  mw: number;
}

export interface ScreeningInput {
  pv: number;
  gsa: number;
  vsa: number;
  lcd: number;
  pld: number;
  vf: number;
  density: number;
  metal_name: string;
  metal_mass: number;
  linker_mass: number;
  product_mass: number;
  smiles: string;
  solvent_name: string;
  solvent_volume: number;
  additive_name: string;
  additive_volume: number;
  modulator_name: string;
  modulator_volume: number;
  modulator_concentration: number;
  reaction_time: number;
  temperature: number;
}

export interface CostEnergyResult {
  mof_cost: number;
  storage_cost: number;
  q_energy: number;
  q_loss: number;
  e_stirr: number;
  e_tot: number;
  econ_feasible: boolean;
  cp_linker: number;
  linker_mw: number;
  e_sensible_solvent: number;
  e_sensible_additive: number;
  e_sensible_modulator: number;
  e_sensible_metal: number;
  e_sensible_linker: number;
  e_sensible_total: number;
}

export interface ClientStructure3D {
  status: "success";
  cif_content: string;
  formula: string;
  cell_params: { a: number; b: number; c: number; alpha: number; beta: number; gamma: number };
  structure_3d: { atoms: string[] };
}

export const PRICE_DATABASE = priceDbData as PriceDatabase;
const PRECOMPUTED_CP = precomputedCpData as Record<string, PrecomputedCpEntry>;

// Exact copy of backend/services/cost_analysis.py CHEM_PROP_DB: [rho g/mL, cp J/(mol·K), mr g/mol]
const CHEM_PROP_DB: Record<string, [number, number, number]> = {
  dmf: [0.9445, 148.16, 73.0938],
  dma: [0.9366, 178.2, 87.12],
  dmac: [0.9366, 178.2, 87.12],
  def: [0.908, 199.0, 101.1469],
  h2o: [0.995, 75.38, 18.0153],
  water: [0.995, 75.38, 18.0153],
  ch2cl2: [1.3255, 96.8, 84.93],
  dea: [1.0966, 198.0, 105.14],
  etoh: [0.7893, 112.4, 46.0684],
  ethanol: [0.7893, 112.4, 46.0684],
  meoh: [0.792, 79.5, 32.0419],
  methanol: [0.792, 79.5, 32.0419],
  nmp: [1.027, 412.4, 99.1311],
  dmpu: [1.03, 180.0, 114.14],
  mecn: [0.787, 96.7, 41.0519],
  acetonitrile: [0.787, 96.7, 41.0519],
  dmso: [1.101, 148.28, 78.133],
  hcl: [1.16, 29.14, 36.461],
  hno3: [1.5129, 53.29, 63.0128],
  hbf4: [1.4, 130.0, 87.82],
  dioxane: [1.036, 147.9, 88.1051],
  c4h8o2: [1.036, 147.9, 88.1051],
  acoh: [1.0446, 123.1, 60.052],
  ch3cooh: [1.0446, 123.1, 60.052],
  h3pmo12o40: [2.6, 500.0, 1825.25],
  naoh: [2.13, 59.52, 39.9971],
  triethylamine: [0.729, 216.43, 101.19],
  tea: [0.729, 216.43, 101.19],
  eg: [1.115, 142.0, 62.07],
  "cuso4·5h2o": [2.284, 100.0, 266.67],
  "cuso4.5h2o": [2.284, 100.0, 266.67],
  "cu(no3)2·3h2o": [2.32, 110.0, 250.0],
  "cu(no3)2.3h2o": [2.32, 110.0, 250.0],
  "cu(no3)2·2.5h2o": [2.3, 105.0, 232.59],
  "cu(no3)2.2.5h2o": [2.3, 105.0, 232.59],
  "zn(no3)2·6h2o": [2.065, 95.0, 297.49],
  "zn(no3)2.6h2o": [2.065, 95.0, 297.49],
};

const PRICE_NAME_ALIASES: Record<string, string> = {
  "cu(no3)2·3h2o": "Cu(NO₃)₂·3H₂O",
  "cu(no3)2.3h2o": "Cu(NO₃)₂·3H₂O",
  "cu(no3)2·2.5h2o": "Cu(NO₃)₂·2.5H₂O",
  "cu(no3)2.2.5h2o": "Cu(NO₃)₂·2.5H₂O",
  "cuso4·5h2o": "CuSO₄·5H₂O",
  "cuso4.5h2o": "CuSO₄·5H₂O",
  "zn(no3)2·6h2o": "Zn(NO₃)₂·6H₂O",
  "zn(no3)2.6h2o": "Zn(NO₃)₂·6H₂O",
  h2bdc: "H₂BDC",
  h3btc: "H₃BTC",
  h2l: "H₂L",
};

const roundN = (v: number, d: number): number => {
  const f = 10 ** d;
  return Math.round((v + Number.EPSILON) * f) / f;
};

export function calculateWug(p: number, GSA: number, VSA: number, vfInput: number, PV: number, LCD: number, PLD: number): number {
  const VF = vfInput > 1.0 ? vfInput / 100.0 : vfInput;
  return (
    -4.47194 + 1.77349 * p + 0.000511149 * GSA + 0.00163429 * VSA +
    3.92696 * VF + 5.59522 * PV - 0.0764434 * LCD + 0.262302 * PLD -
    0.163317 * p ** 2 - 0.00133171 * p * GSA + 7.69048e-5 * p * VSA -
    2.66592 * p * VF + 2.45092 * p * PV + 0.089082 * p * LCD -
    0.0975448 * p * PLD - 4.1166e-8 * GSA ** 2 - 1.15768e-7 * GSA * VSA +
    0.00280453 * GSA * VF - 2.35326e-5 * GSA * PV + 8.39123e-6 * GSA * LCD -
    3.89128e-6 * GSA * PLD + 2.21456e-7 * VSA ** 2 - 0.00231186 * VSA * VF -
    0.00180075 * VSA * PV + 4.34998e-6 * VSA * LCD + 1.65433e-5 * VSA * PLD +
    4.52648 * VF ** 2 - 3.82519 * VF * PV - 0.0639716 * VF * LCD -
    0.283064 * VF * PLD - 0.0213098 * PV ** 2 + 0.000824477 * PV * LCD +
    0.00253194 * PV * PLD + 0.000521033 * LCD ** 2 + 0.000700743 * LCD * PLD -
    0.000244913 * PLD ** 2
  );
}

export function calculateWuv(p: number, GSA: number, VSA: number, vfInput: number, PV: number, LCD: number, PLD: number): number {
  const VF = vfInput > 1.0 ? vfInput / 100.0 : vfInput;
  return (
    -49.6238 + 17.4843 * p - 0.000310481 * GSA + 0.0214365 * VSA +
    32.4082 * VF + 14.1933 * PV + 0.0660557 * LCD + 1.66494 * PLD -
    1.79789 * p ** 2 - 0.00754047 * p * GSA - 0.0012505 * p * VSA -
    22.99 * p * VF + 69.0864 * p * PV + 0.861169 * p * LCD -
    0.523851 * p * PLD + 1.51676e-7 * GSA ** 2 + 3.18358e-7 * GSA * VSA +
    0.0145422 * GSA * VF - 5.75705e-5 * GSA * PV + 0.000157672 * GSA * LCD -
    2.93554e-5 * GSA * PLD + 7.11672e-7 * VSA ** 2 - 0.0162344 * VSA * VF -
    0.0208807 * VSA * PV + 3.334e-5 * VSA * LCD + 0.000196064 * VSA * PLD +
    44.1803 * VF ** 2 - 14.2407 * VF * PV - 1.95209 * VF * LCD -
    2.23509 * VF * PLD - 0.0384937 * PV ** 2 - 0.00185746 * PV * LCD +
    0.0410538 * PV * PLD + 0.00735029 * LCD ** 2 + 0.00119741 * LCD * PLD +
    0.00386859 * PLD ** 2
  );
}

export function lookupPrecomputedCp(smiles: string, temperatureC: number): { cp: number; mw: number } | null {
  const entry = PRECOMPUTED_CP[smiles.trim()];
  if (!entry) return null;
  if (entry.verified_cp !== null) return { cp: entry.verified_cp, mw: entry.mw };

  const T = temperatureC + 273.15;
  let cpJoback = 200.0;
  if (entry.joback_poly) {
    const [a, b, c, d] = entry.joback_poly;
    const raw = a + b * T + c * T ** 2 + d * T ** 3;
    if (raw > 0) return { cp: raw + entry.delta_cp, mw: entry.mw };
  }
  return { cp: cpJoback, mw: entry.mw };
}

function getPrice(category: "metals" | "solvents" | "additives" | "modulators", name: string, fallback: number): number {
  if (!name || name === "-") return 0.0;
  const rawLower = name.trim().toLowerCase();
  const target = (PRICE_NAME_ALIASES[rawLower] ?? name.trim()).toLowerCase();
  const catDb = PRICE_DATABASE[category] ?? {};

  for (const [k, v] of Object.entries(catDb)) {
    if (k.trim().toLowerCase() === target) return v.price_eur_per_ml ?? v.price_eur_per_g ?? fallback;
  }
  for (const [k, v] of Object.entries(catDb)) {
    const kClean = k.trim().toLowerCase();
    if (target.includes(kClean) || kClean.includes(target)) return v.price_eur_per_ml ?? v.price_eur_per_g ?? fallback;
  }
  return fallback;
}

function getChemProp(name: string, isMetal = false): [number, number, number] {
  if (!name || name === "-" || name === "0") return [0.0, 0.0, 1.0];
  const subMap: Record<string, string> = {
    "\u2080": "0", "\u2081": "1", "\u2082": "2", "\u2083": "3", "\u2084": "4",
    "\u2085": "5", "\u2086": "6", "\u2087": "7", "\u2088": "8", "\u2089": "9",
  };
  const n = name.replace(/[\u2080-\u2089]/g, (ch) => subMap[ch] ?? ch).trim().toLowerCase().replace(/ /g, "");
  if (n in CHEM_PROP_DB) return CHEM_PROP_DB[n];
  for (const [key, props] of Object.entries(CHEM_PROP_DB)) {
    if (key.includes(n) || n.includes(key)) return props;
  }
  return isMetal ? [1.0, 100.0, 200.0] : [1.0, 75.0, 100.0];
}

export function calculateCostAndEnergyLocal(
  input: ScreeningInput,
  cpOverride?: { cp: number; mw: number } | null
): CostEnergyResult {
  const smiles = input.smiles.trim();
  const wug = calculateWug(input.density, input.gsa, input.vsa, input.vf, input.pv, input.lcd, input.pld);
  const wuv = calculateWuv(input.density, input.gsa, input.vsa, input.vf, input.pv, input.lcd, input.pld);
  const uptakeEntry = PRICE_DATABASE.uptake_data?.[smiles];
  const gravWc = uptakeEntry?.gravimetric_wc_percent ?? wug;
  const volWc = uptakeEntry?.volumetric_wc_g_per_l ?? wuv;

  const linkerEntry = smiles && smiles !== "-" ? PRICE_DATABASE.smiles_mapping?.mapping?.[smiles] : undefined;
  const linkerPriceEurPerG = linkerEntry?.price_eur_per_g ?? 10.0;

  const prodForCost = input.product_mass <= 0 ? Math.max(input.metal_mass + input.linker_mass, 100.0) : input.product_mass;
  const sfGen = (prodForCost / 1e7) ** 0.56;
  const sfLinker = (prodForCost / 1e7) ** 0.67;

  const metalCost = getPrice("metals", input.metal_name, 0.01) * (input.metal_mass / 1000.0) * sfGen;
  const linkerCost = linkerPriceEurPerG * (input.linker_mass / 1000.0) * sfLinker;
  const solventCost = getPrice("solvents", input.solvent_name, 0.0) * input.solvent_volume * sfGen;
  const additiveCost = getPrice("additives", input.additive_name, 0.0) * input.additive_volume * sfGen;
  const modulatorCost = getPrice("modulators", input.modulator_name, 0.0) * input.modulator_volume * sfGen;

  const totalScaledEur = metalCost + solventCost + additiveCost + modulatorCost + linkerCost;
  const mofCost = (totalScaledEur / (prodForCost / 1e6)) * (PRICE_DATABASE.eur_to_usd || 1.15);
  const storageCost = gravWc <= 0 ? 99999.0 : Math.min(50000.0, mofCost / (gravWc / 100.0));

  const cpResolved = cpOverride ?? lookupPrecomputedCp(smiles, input.temperature) ?? { cp: 200.0, mw: 300.0 };
  const cpLinker = cpResolved.cp > 0 ? cpResolved.cp : 150.0;
  const linkerMw = cpResolved.mw;

  const [rhoSolv, cpSolv, mrSolv] = getChemProp(input.solvent_name);
  const [rhoAdd, cpAdd, mrAdd] = getChemProp(input.additive_name);
  const [rhoMod, cpMod, mrMod] = getChemProp(input.modulator_name);
  const [, cpMetal, mrMetal] = getChemProp(input.metal_name, true);

  const modConc = Math.max(0.0, Math.min(100.0, input.modulator_concentration > 0 ? input.modulator_concentration : 100.0));
  const concFactor = input.modulator_volume > 0 ? modConc / 100.0 : 0.0;
  const vModPure = input.modulator_volume > 0 ? input.modulator_volume * concFactor : 0.0;

  const mSolvG = input.solvent_volume > 0 ? input.solvent_volume * rhoSolv : 0.0;
  const mAddG = input.additive_volume > 0 ? input.additive_volume * rhoAdd : 0.0;
  const mModG = input.modulator_volume > 0 ? input.modulator_volume * rhoMod : 0.0;

  const nSolv = input.solvent_volume > 0 ? mSolvG / mrSolv : 0.0;
  const nAdd = input.additive_volume > 0 ? mAddG / mrAdd : 0.0;
  const nMod = input.modulator_volume > 0 ? (mModG / mrMod) * concFactor : 0.0;
  const nMetal = input.metal_mass > 0 ? input.metal_mass / 1000.0 / mrMetal : 0.0;
  const linkerFactor = smiles && smiles.length <= 10 ? 0.1 : 1.0;
  const nLinker = input.linker_mass > 0 ? (input.linker_mass / 1000.0 / linkerMw) * linkerFactor : 0.0;

  const deltaT = Math.max(0.0, input.temperature + 273.15 - 298.15);
  const eSolv = nSolv * cpSolv * deltaT;
  const eAdd = nAdd * cpAdd * deltaT;
  const eMod = nMod * cpMod * deltaT;
  const eMetal = nMetal * cpMetal * deltaT;
  const eLinker = nLinker * cpLinker * deltaT;
  const eSensTotal = eSolv + eAdd + eMod + eMetal + eLinker;

  const heatEff = 0.75;
  const vReactorL =
    gravWc > 0 && volWc > 0 ? (1.2 * (input.product_mass / 1000.0)) / (volWc / (gravWc * 100)) : 0.001;
  const qEnergy = vReactorL > 0 ? ((eSensTotal / (heatEff * vReactorL)) * 1000) / 1e6 : 0.0;
  const qLoss = (3.303 * deltaT * input.reaction_time * 3600.0) / (heatEff * 1_000_000);

  const vLiquidL = (input.solvent_volume + input.additive_volume + vModPure) / 1000.0;
  const mTotalG = mSolvG + mAddG + mModG * concFactor + (Math.max(0, input.metal_mass) + Math.max(0, input.linker_mass)) / 1000.0;
  const densityTotal = vLiquidL > 0 ? mTotalG / vLiquidL : 0.0;
  const eStirr = densityTotal > 0 && input.reaction_time > 0 ? (0.0162 * densityTotal * input.reaction_time * 3600) / 1_000_000.0 : 0.0;
  const eTot = qEnergy + qLoss + eStirr;

  return {
    mof_cost: mofCost,
    storage_cost: storageCost,
    q_energy: qEnergy,
    q_loss: qLoss,
    e_stirr: eStirr,
    e_tot: eTot,
    econ_feasible: mofCost <= 30.0 && storageCost <= 300.0 && input.reaction_time <= 48.0 && input.temperature <= 180.0,
    cp_linker: roundN(cpLinker, 2),
    linker_mw: roundN(linkerMw, 4),
    e_sensible_solvent: roundN(eSolv, 2),
    e_sensible_additive: roundN(eAdd, 2),
    e_sensible_modulator: roundN(eMod, 2),
    e_sensible_metal: roundN(eMetal, 2),
    e_sensible_linker: roundN(eLinker, 2),
    e_sensible_total: roundN(eSensTotal, 2),
  };
}

const cifNum = (line: string): number => {
  const parts = line.trim().split(/\s+/);
  const raw = (parts[1] ?? "0").split("(")[0];
  const val = parseFloat(raw);
  return Number.isFinite(val) ? val : 0;
};

export function parseCifClient(cifText: string): ClientStructure3D {
  const lines = cifText.split(/\r?\n/);
  const cell = { a: 0, b: 0, c: 0, alpha: 90, beta: 90, gamma: 90 };
  let formula = "";
  const atoms: string[] = [];

  let headers: string[] = [];
  let inLoop = false;
  let readingHeaders = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("_cell_length_a")) cell.a = cifNum(line);
    else if (line.startsWith("_cell_length_b")) cell.b = cifNum(line);
    else if (line.startsWith("_cell_length_c")) cell.c = cifNum(line);
    else if (line.startsWith("_cell_angle_alpha")) cell.alpha = cifNum(line);
    else if (line.startsWith("_cell_angle_beta")) cell.beta = cifNum(line);
    else if (line.startsWith("_cell_angle_gamma")) cell.gamma = cifNum(line);
    else if (line.startsWith("_chemical_formula_sum")) {
      const rest = line.replace(/^_chemical_formula_sum\s+/, "").trim().replace(/^['"]|['"]$/g, "");
      if (rest) formula = rest;
    }

    if (line === "loop_" && (lines[i + 1] ?? "").trim().includes("_atom_site")) {
      inLoop = true;
      readingHeaders = true;
      headers = [];
      continue;
    }
    if (inLoop && readingHeaders) {
      if (line.startsWith("_atom_site")) {
        headers.push(line);
        continue;
      }
      readingHeaders = false;
    }
    if (inLoop && !readingHeaders) {
      if (!line || line.startsWith("loop_") || line.startsWith("_") || line.startsWith("#")) {
        inLoop = false;
        continue;
      }
      const cols = line.split(/\s+/);
      if (cols.length >= headers.length) {
        const typeIdx = headers.findIndex((h) => h.includes("_atom_site_type_symbol"));
        const labelIdx = headers.findIndex((h) => h.includes("_atom_site_label"));
        const colIdx = typeIdx >= 0 ? typeIdx : labelIdx;
        const sym = colIdx >= 0 ? cols[colIdx].replace(/[^A-Za-z]/g, "") : "";
        if (sym) atoms.push(sym);
      }
    }
  }

  if (!formula && atoms.length > 0) {
    const counts = new Map<string, number>();
    for (const a of atoms) counts.set(a, (counts.get(a) ?? 0) + 1);
    formula = [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([el, n]) => (n > 1 ? `${el}${n}` : el))
      .join("");
  }

  return { status: "success", cif_content: cifText, formula, cell_params: cell, structure_3d: { atoms } };
}
