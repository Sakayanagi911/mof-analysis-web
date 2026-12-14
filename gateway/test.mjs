import test from "node:test";
import assert from "node:assert/strict";

import worker, { resetGatewayStateForTest } from "./src/index.ts";

function createMocks(handlers) {
  const kvStore = new Map();
  let kvWrites = 0;
  const edgeCache = new Map();
  const calls = [];

  globalThis.caches = {
    default: {
      async match(req) {
        const hit = edgeCache.get(typeof req === "string" ? req : req.url);
        return hit ? hit.clone() : undefined;
      },
      async put(req, res) {
        edgeCache.set(typeof req === "string" ? req : req.url, res.clone());
      },
    },
  };

  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    calls.push({ url, headers: init.headers });
    for (const [prefix, fn] of Object.entries(handlers)) {
      if (url.startsWith(prefix)) return fn(url, init);
    }
    throw new Error(`Unexpected fetch to ${url}`);
  };

  const env = {
    ALLOWED_ORIGINS: "https://triaxismof.id,http://localhost:3000",
    GATEWAY_SECRET: "gw-secret-123",
    BACKEND_NODES: JSON.stringify([
      { id: "render-xtb", url: "https://render.mock", priority: 1, capabilities: ["xtb", "cp"] },
      { id: "koyeb-xtb", url: "https://koyeb.mock", priority: 2, capabilities: ["xtb", "cp"] },
      { id: "paw-light", url: "https://paw.mock", priority: 3, capabilities: ["cp"] },
    ]),
    LB_STATE: {
      async get(k) { return kvStore.get(k) ?? null; },
      async put(k, v) { kvWrites += 1; kvStore.set(k, v); },
    },
  };

  const waitPromises = [];
  const ctx = {
    waitUntil(p) { waitPromises.push(p); },
    passThroughOnException() {},
  };

  return { env, ctx, calls, getKvWrites: () => kvWrites, flush: () => Promise.all(waitPromises) };
}

test("GET /health hides backend URLs and enforces strict CORS allowlist", async () => {
  resetGatewayStateForTest();
  const { env, ctx } = createMocks({});

  const allowedRes = await worker.fetch(
    new Request("https://api.triaxismof.id/health", { headers: { Origin: "https://triaxismof.id" } }),
    env,
    ctx
  );
  assert.equal(allowedRes.status, 200);
  assert.equal(allowedRes.headers.get("Access-Control-Allow-Origin"), "https://triaxismof.id");
  const text = await allowedRes.text();
  assert.ok(!text.includes("render.mock"));
  assert.ok(!text.includes("paw.mock"));

  const blockedCors = await worker.fetch(
    new Request("https://api.triaxismof.id/health", { headers: { Origin: "https://evil.example" } }),
    env,
    ctx
  );
  assert.equal(blockedCors.headers.get("Access-Control-Allow-Origin"), null);
});

test("xTB failover skips unhealthy node, never routes to cp-only paw-light, caches on completion", async () => {
  resetGatewayStateForTest();
  const { env, ctx, calls, getKvWrites, flush } = createMocks({
    "https://render.mock/api/jobs/xtb": async () => new Response("down", { status: 503 }),
    "https://koyeb.mock/api/jobs/xtb": async (_u, init) => {
      assert.equal(init.headers.get("X-Gateway-Secret"), "gw-secret-123");
      return new Response(JSON.stringify({ job_id: "job-77", status: "queued" }), { status: 202 });
    },
    "https://koyeb.mock/api/jobs/job-77": async () =>
      new Response(JSON.stringify({ job_id: "job-77", status: "done", results: { conformational_energy_kcal: 31.2 } }), { status: 200 }),
  });

  const submit = await worker.fetch(
    new Request("https://api.triaxismof.id/api/jobs/xtb", { method: "POST", body: "1\n\nC 0 0 0\n" }),
    env,
    ctx
  );
  assert.equal(submit.status, 202);
  const subJson = await submit.json();
  assert.equal(subJson.node_id, "koyeb-xtb");
  assert.equal(subJson.job_id, "job-77");
  assert.equal(calls.some((c) => c.url.startsWith("https://paw.mock")), false);

  const poll = await worker.fetch(
    new Request(`https://api.triaxismof.id/api/jobs/${subJson.node_id}/${subJson.job_id}?ck=${subJson.cache_key}`),
    env,
    ctx
  );
  assert.equal(poll.status, 200);
  await flush();
  assert.equal(getKvWrites(), 1);

  // Second identical upload hits Edge Cache directly without contacting any backend
  const beforeCount = calls.length;
  const cachedRes = await worker.fetch(
    new Request("https://api.triaxismof.id/api/jobs/xtb", { method: "POST", body: "1\n\nC 0 0 0\n" }),
    env,
    ctx
  );
  assert.equal(cachedRes.status, 200);
  const cachedJson = await cachedRes.json();
  assert.equal(cachedJson.cached, true);
  assert.equal(cachedJson.results.conformational_energy_kcal, 31.2);
  assert.equal(calls.length, beforeCount);
});

test("cp-estimate falls back to paw-light when Docker nodes fail, and >2MB xTB upload returns 413", async () => {
  resetGatewayStateForTest();
  const { env, ctx } = createMocks({
    "https://render.mock/api/cp-estimate": async () => { throw new Error("timeout"); },
    "https://koyeb.mock/api/cp-estimate": async () => new Response("err", { status: 502 }),
    "https://paw.mock/api/cp-estimate": async () =>
      new Response(JSON.stringify({ cp_final_j_mol_k: 123.4, linker_mw: 150.0 }), { status: 200 }),
  });

  const cpRes = await worker.fetch(
    new Request("https://api.triaxismof.id/api/cp-estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles: "CCCCCC(=O)O", temperature_c: 85 }),
    }),
    env,
    ctx
  );
  assert.equal(cpRes.status, 200);
  assert.equal((await cpRes.json()).cp_final_j_mol_k, 123.4);

  const big = new Uint8Array(2 * 1024 * 1024 + 10);
  const tooBigRes = await worker.fetch(
    new Request("https://api.triaxismof.id/api/jobs/xtb", { method: "POST", body: big }),
    env,
    ctx
  );
  assert.equal(tooBigRes.status, 413);
});

test("scheduled probe skips KV writes when node health state is unchanged", async () => {
  resetGatewayStateForTest();
  const { env, ctx, getKvWrites, flush } = createMocks({
    "https://render.mock/health": async () => new Response(JSON.stringify({ xtb_available: true }), { status: 200 }),
    "https://koyeb.mock/health": async () => new Response(JSON.stringify({ xtb_available: true }), { status: 200 }),
    "https://paw.mock/health": async () => new Response(JSON.stringify({ xtb_available: false }), { status: 200 }),
  });

  await worker.scheduled({ cron: "*/20 * * * *", scheduledTime: Date.now() }, env, ctx);
  await flush();
  assert.equal(getKvWrites(), 1); // Initial hydration snapshot write

  await worker.scheduled({ cron: "*/20 * * * *", scheduledTime: Date.now() }, env, ctx);
  await flush();
  assert.equal(getKvWrites(), 1); // Unchanged -> 0 additional KV writes
});
