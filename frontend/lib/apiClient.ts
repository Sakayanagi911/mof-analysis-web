export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:8787";

export interface LinkerStructureData {
  atoms: Array<{ symbol: string; x: number; y: number; z: number }>;
  bonds: Array<[number, number]>;
  num_atoms: number;
  delta_r?: number[];
  delta_r_min?: number;
  delta_r_max?: number;
}

export interface StructureAnalysisResult {
  conformational_energy_kcal: number;
  rmsd_final_angstrom: number;
  me_delta_length_angstrom: number;
  me_delta_angle_deg: number;
  structure_status: string;
  structure_feasible: boolean | null;
  xtb_available: boolean;
  stability_score: string;
  stability_level: number;
  upload_mode: string;
  free_structure: LinkerStructureData | null;
  embedded_structure: LinkerStructureData | null;
}

export function warmGateway(): void {
  fetch(`${API_BASE}/warmup`, { method: "GET", keepalive: true }).catch(() => {});
}

export async function fetchCustomCp(
  smiles: string,
  temperatureC: number,
  signal?: AbortSignal
): Promise<{ cp: number; mw: number } | null> {
  try {
    const res = await fetch(`${API_BASE}/api/cp-estimate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles, temperature_c: temperatureC }),
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { cp_final_j_mol_k?: number; linker_mw?: number };
    if (typeof data.cp_final_j_mol_k === "number" && typeof data.linker_mw === "number") {
      return { cp: data.cp_final_j_mol_k, mw: data.linker_mw };
    }
    return null;
  } catch {
    return null;
  }
}

function emptyStructureFallback(statusText: string, uploadMode: string, xtbAvailable: boolean): StructureAnalysisResult {
  return {
    conformational_energy_kcal: 0.0,
    rmsd_final_angstrom: 0.0,
    me_delta_length_angstrom: 0.0,
    me_delta_angle_deg: 0.0,
    structure_status: statusText,
    structure_feasible: null,
    xtb_available: xtbAvailable,
    stability_score: "Unknown",
    stability_level: 0,
    upload_mode: uploadMode,
    free_structure: null,
    embedded_structure: null,
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}

export async function runXtbJob(
  formData: FormData,
  uploadMode: string,
  onStatus: (statusText: string) => void,
  signal?: AbortSignal
): Promise<StructureAnalysisResult> {
  try {
    onStatus("Submitting to xTB worker...");
    const res = await fetch(`${API_BASE}/api/jobs/xtb`, { method: "POST", body: formData, signal });

    if (res.status === 404) {
      // Legacy backend without async /api/jobs/xtb
      const legacy = await fetch(`${API_BASE}/analyze`, { method: "POST", body: formData, signal });
      if (!legacy.ok) throw new Error(`HTTP ${legacy.status}`);
      const json = (await legacy.json()) as { status?: string; results?: Partial<StructureAnalysisResult> };
      if (json.status === "success" && json.results) {
        return { ...emptyStructureFallback("Analyzed", uploadMode, true), ...json.results, upload_mode: uploadMode };
      }
      throw new Error("Legacy analyze returned invalid payload");
    }

    if (res.status === 200) {
      const hit = (await res.json()) as { cached?: boolean; results?: StructureAnalysisResult };
      if (hit.results) {
        return {
          ...hit.results,
          structure_status: hit.cached ? `${hit.results.structure_status} (cached)` : hit.results.structure_status,
        };
      }
    }

    if (res.status !== 202) {
      return emptyStructureFallback(
        "xTB workers temporarily unavailable — ML, Cost & 3D remain active",
        uploadMode,
        false
      );
    }

    const { job_id, node_id, cache_key } = (await res.json()) as {
      job_id: string;
      node_id?: string;
      cache_key?: string;
    };
    const pollPath = node_id
      ? `${API_BASE}/api/jobs/${encodeURIComponent(node_id)}/${encodeURIComponent(job_id)}${cache_key ? `?ck=${cache_key}` : ""}`
      : `${API_BASE}/api/jobs/${encodeURIComponent(job_id)}`;

    onStatus("Queued on xTB worker...");
    for (let attempt = 0; attempt < 90; attempt++) {
      await sleep(2000, signal);
      const poll = await fetch(pollPath, { signal });
      if (!poll.ok) continue;
      const job = (await poll.json()) as { status: string; results?: StructureAnalysisResult; error?: string };
      if (job.status === "running") {
        onStatus("Running quantum calculation...");
      } else if (job.status === "done" && job.results) {
        return job.results;
      } else if (job.status === "error") {
        return emptyStructureFallback(`xTB analysis failed: ${job.error ?? "Unknown error"}`, uploadMode, true);
      }
    }

    return emptyStructureFallback("xTB worker timed out — ML, Cost & 3D remain active", uploadMode, false);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    return emptyStructureFallback(
      "xTB workers temporarily unavailable — ML, Cost & 3D remain active",
      uploadMode,
      false
    );
  }
}
