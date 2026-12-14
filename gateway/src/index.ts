type Capability = "xtb" | "cp";
type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface BackendNode {
  id: string;
  url: string;
  priority: number;
  capabilities: Capability[];
}

interface NodeHealth {
  state: CircuitState;
  failures: number;
  openedAt: number;
  xtbAvailable: boolean;
}

export interface Env {
  BACKEND_NODES: string;
  ALLOWED_ORIGINS?: string;
  GATEWAY_SECRET?: string;
  LB_STATE?: KVNamespace;
}

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const CIRCUIT_FAIL_THRESHOLD = 2;
const CIRCUIT_COOLDOWN_MS = 60_000;
const WARMUP_COOLDOWN_MS = 300_000;
const RATE_WINDOW_MS = 600_000;
const RATE_MAX_XTB = 10;
const CACHE_TTL_SEC = 604_800;
const KV_KEY = "pool_health_v1";

// ponytail: KV circuit state is eventually consistent across PoPs; move to Durable Object if strict global state is needed
let memHealth: Record<string, NodeHealth> = {};
let kvHydrated = false;
let lastWarmupMs = 0;

// ponytail: per-isolate Map rate limiter; use Cloudflare Rate Limiting rule in dashboard for strict global enforcement
const ipBuckets = new Map<string, number[]>();

function parseNodes(env: Env): BackendNode[] {
  const parsed = JSON.parse(env.BACKEND_NODES || "[]") as BackendNode[];
  return [...parsed].sort((a, b) => a.priority - b.priority);
}

function getAllowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const allow = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allow.includes(origin) ? origin : null;
}

function withCors(res: Response, request: Request, env: Env): Response {
  const headers = new Headers(res.headers);
  const allowed = getAllowedOrigin(request, env);
  if (allowed) {
    headers.set("Access-Control-Allow-Origin", allowed);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Vary", "Origin");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function jsonResponse(body: unknown, status: number, request: Request, env: Env): Response {
  return withCors(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
    request,
    env
  );
}

async function hydrateHealth(env: Env): Promise<void> {
  if (kvHydrated || !env.LB_STATE) return;
  kvHydrated = true;
  const raw = await env.LB_STATE.get(KV_KEY);
  if (raw) memHealth = JSON.parse(raw) as Record<string, NodeHealth>;
}

function getHealth(node: BackendNode): NodeHealth {
  const existing = memHealth[node.id];
  if (existing) return existing;
  const initial: NodeHealth = {
    state: "CLOSED",
    failures: 0,
    openedAt: 0,
    xtbAvailable: node.capabilities.includes("xtb"),
  };
  memHealth[node.id] = initial;
  return initial;
}

function isCallable(health: NodeHealth, now: number): boolean {
  if (health.state !== "OPEN") return true;
  if (now - health.openedAt >= CIRCUIT_COOLDOWN_MS) {
    health.state = "HALF_OPEN";
    return true;
  }
  return false;
}

async function persistIfChanged(env: Env, snapshotBefore: string): Promise<void> {
  if (!env.LB_STATE) return;
  const snapshotAfter = JSON.stringify(memHealth);
  if (snapshotAfter !== snapshotBefore) {
    await env.LB_STATE.put(KV_KEY, snapshotAfter);
  }
}

function markSuccess(node: BackendNode, xtbAvailable?: boolean): void {
  const h = getHealth(node);
  h.state = "CLOSED";
  h.failures = 0;
  h.openedAt = 0;
  if (typeof xtbAvailable === "boolean") h.xtbAvailable = xtbAvailable;
}

function markFailure(node: BackendNode, now: number): void {
  const h = getHealth(node);
  h.failures += 1;
  if (h.state === "HALF_OPEN" || h.failures >= CIRCUIT_FAIL_THRESHOLD) {
    h.state = "OPEN";
    h.openedAt = now;
  }
}

function checkRateLimit(request: Request, now: number): boolean {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const recent = (ipBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_XTB) {
    ipBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipBuckets.set(ip, recent);
  return true;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getEdgeCache(): Cache | null {
  return typeof caches !== "undefined" && caches.default ? caches.default : null;
}

function buildUpstreamHeaders(request: Request, env: Env, preserveContentType = true): Headers {
  const headers = new Headers();
  if (preserveContentType) {
    const ct = request.headers.get("Content-Type");
    if (ct) headers.set("Content-Type", ct);
  }
  if (env.GATEWAY_SECRET) headers.set("X-Gateway-Secret", env.GATEWAY_SECRET);
  return headers;
}

function candidatesFor(nodes: BackendNode[], capability: Capability, now: number): BackendNode[] {
  return nodes.filter((n) => {
    if (!n.capabilities.includes(capability)) return false;
    const h = getHealth(n);
    if (capability === "xtb" && !h.xtbAvailable) return false;
    return isCallable(h, now);
  });
}

async function forwardWithFailover(
  nodes: BackendNode[],
  capability: Capability,
  path: string,
  initBuilder: () => RequestInit,
  env: Env,
  ctx: ExecutionContext
): Promise<{ node: BackendNode; response: Response } | null> {
  const now = Date.now();
  const candidates = candidatesFor(nodes, capability, now);
  const before = JSON.stringify(memHealth);

  for (const node of candidates) {
    try {
      const res = await fetch(`${node.url}${path}`, initBuilder());
      if (res.status < 500 && res.status !== 429) {
        markSuccess(node);
        ctx.waitUntil(persistIfChanged(env, before));
        return { node, response: res };
      }
      if (res.status >= 500) markFailure(node, Date.now());
    } catch {
      markFailure(node, Date.now());
    }
  }
  ctx.waitUntil(persistIfChanged(env, before));
  return null;
}

async function probeNode(node: BackendNode): Promise<void> {
  try {
    const res = await fetch(`${node.url}/health`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) {
      markFailure(node, Date.now());
      return;
    }
    const data = (await res.json()) as { xtb_available?: boolean };
    markSuccess(node, typeof data.xtb_available === "boolean" ? data.xtb_available : undefined);
  } catch {
    markFailure(node, Date.now());
  }
}

export function resetGatewayStateForTest(): void {
  memHealth = {};
  kvHydrated = false;
  lastWarmupMs = 0;
  ipBuckets.clear();
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }), request, env);
    }

    await hydrateHealth(env);
    const url = new URL(request.url);
    const nodes = parseNodes(env);
    const now = Date.now();

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse(
        {
          status: "ok",
          pool: nodes.map((n) => {
            const h = getHealth(n);
            return {
              id: n.id,
              priority: n.priority,
              capabilities: n.capabilities,
              circuit: h.state,
              xtb_available: h.xtbAvailable,
            };
          }),
        },
        200,
        request,
        env
      );
    }

    if (request.method === "GET" && url.pathname === "/warmup") {
      if (now - lastWarmupMs >= WARMUP_COOLDOWN_MS) {
        lastWarmupMs = now;
        const primary = nodes.find((n) => n.capabilities.includes("xtb")) ?? nodes[0];
        if (primary) ctx.waitUntil(probeNode(primary));
      }
      return jsonResponse({ status: "accepted" }, 202, request, env);
    }

    if (request.method === "POST" && url.pathname === "/api/cp-estimate") {
      const bodyBuf = await request.arrayBuffer();
      if (bodyBuf.byteLength > 65_536) {
        return jsonResponse({ detail: "Payload too large" }, 413, request, env);
      }
      const cacheKeyHex = await sha256Hex(bodyBuf);
      const cache = getEdgeCache();
      const cacheReq = new Request(`https://cache.triaxismof.internal/cp/${cacheKeyHex}`);
      const cached = cache ? await cache.match(cacheReq) : undefined;
      if (cached) return withCors(cached, request, env);

      const hit = await forwardWithFailover(
        nodes,
        "cp",
        "/api/cp-estimate",
        () => ({
          method: "POST",
          headers: buildUpstreamHeaders(request, env),
          body: bodyBuf,
          signal: AbortSignal.timeout(10_000),
        }),
        env,
        ctx
      );
      if (!hit) return jsonResponse({ detail: "All CP backends unavailable" }, 503, request, env);

      const bodyText = await hit.response.text();
      const out = new Response(bodyText, {
        status: hit.response.status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": hit.response.ok ? `public, max-age=${CACHE_TTL_SEC}` : "no-store",
        },
      });
      if (hit.response.ok && cache) ctx.waitUntil(cache.put(cacheReq, out.clone()));
      return withCors(out, request, env);
    }

    if (request.method === "POST" && url.pathname === "/api/jobs/xtb") {
      if (!checkRateLimit(request, now)) {
        return jsonResponse({ detail: "Rate limit exceeded for xTB jobs" }, 429, request, env);
      }
      const bodyBuf = await request.arrayBuffer();
      if (bodyBuf.byteLength === 0 || bodyBuf.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ detail: "Upload must be between 1 byte and 2 MB" }, 413, request, env);
      }

      const cacheKeyHex = await sha256Hex(bodyBuf);
      const cache = getEdgeCache();
      const cacheReq = new Request(`https://cache.triaxismof.internal/xtb/${cacheKeyHex}`);
      const cached = cache ? await cache.match(cacheReq) : undefined;
      if (cached) {
        const cachedData = await cached.json();
        return jsonResponse({ status: "done", cached: true, results: cachedData }, 200, request, env);
      }

      const hit = await forwardWithFailover(
        nodes,
        "xtb",
        "/api/jobs/xtb",
        () => ({
          method: "POST",
          headers: buildUpstreamHeaders(request, env),
          body: bodyBuf,
          signal: AbortSignal.timeout(10_000),
        }),
        env,
        ctx
      );
      if (!hit) return jsonResponse({ detail: "All xTB workers unavailable or busy" }, 503, request, env);

      const payload = (await hit.response.json()) as Record<string, unknown>;
      return jsonResponse(
        { ...payload, node_id: hit.node.id, cache_key: cacheKeyHex },
        hit.response.status,
        request,
        env
      );
    }

    const jobMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)\/([^/]+)$/);
    if (request.method === "GET" && jobMatch) {
      const [, nodeId, jobId] = jobMatch;
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return jsonResponse({ detail: "Unknown backend node" }, 404, request, env);

      try {
        const upstream = await fetch(`${node.url}/api/jobs/${encodeURIComponent(jobId)}`, {
          headers: buildUpstreamHeaders(request, env, false),
          signal: AbortSignal.timeout(10_000),
        });
        const data = (await upstream.json()) as { status?: string; results?: unknown };
        const ck = url.searchParams.get("ck");
        const cache = getEdgeCache();
        if (upstream.ok && data.status === "done" && data.results && ck && /^[0-9a-f]{64}$/.test(ck) && cache) {
          const cacheReq = new Request(`https://cache.triaxismof.internal/xtb/${ck}`);
          const toCache = new Response(JSON.stringify(data.results), {
            status: 200,
            headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_TTL_SEC}` },
          });
          ctx.waitUntil(cache.put(cacheReq, toCache));
        }
        return jsonResponse(data, upstream.status, request, env);
      } catch {
        return jsonResponse({ detail: "Upstream job poll failed" }, 502, request, env);
      }
    }

    if (request.method === "POST" && url.pathname === "/analyze") {
      const bodyBuf = await request.arrayBuffer();
      if (bodyBuf.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ detail: "Payload too large" }, 413, request, env);
      }
      const preview = new TextDecoder().decode(bodyBuf.slice(0, 8192)).toLowerCase();
      const needsXtb = preview.includes(".xyz") || preview.includes(".cif");
      const hit = await forwardWithFailover(
        nodes,
        needsXtb ? "xtb" : "cp",
        "/analyze",
        () => ({
          method: "POST",
          headers: buildUpstreamHeaders(request, env),
          body: bodyBuf,
          signal: AbortSignal.timeout(needsXtb ? 60_000 : 12_000),
        }),
        env,
        ctx
      );
      if (!hit) return jsonResponse({ detail: "No healthy backend available" }, 503, request, env);
      return withCors(new Response(hit.response.body, { status: hit.response.status, headers: hit.response.headers }), request, env);
    }

    return jsonResponse({ detail: "Not found" }, 404, request, env);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    await hydrateHealth(env);
    const nodes = parseNodes(env);
    const before = JSON.stringify(memHealth);
    await Promise.all(nodes.map((n) => probeNode(n)));
    ctx.waitUntil(persistIfChanged(env, before));
  },
} satisfies ExportedHandler<Env>;
