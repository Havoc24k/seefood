// SeeFood sync API (free). Pure logic with an injected `db`, so it can be tested
// without AWS. See index.mjs for the DynamoDB-backed wiring.
//
// Auth model: no accounts. The caller's "sync code" (20 chars, Crockford base32)
// is sent as a Bearer token. Only its SHA-256 hash is stored. Abuse is bounded by
// a per-code store cap, request size limits and API Gateway throttling.
import { createHash } from "node:crypto";

const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{20}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9\-_.%:]{0,199}$/i; // e.g. "kfc", "wolt:kfc"
const MAX_PUSH_ITEMS = 500;
const MAX_STORES_PER_CODE = 2000; // includes not-yet-expired tombstones
const MAX_BODY_BYTES = 256 * 1024;

const json = (statusCode, body) => ({
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
});

export const normalizeCode = (raw) =>
    String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");

export const hashCode = (code) => createHash("sha256").update(code).digest("hex");

function bearerCode(headers) {
    const h = headers["authorization"] || headers["Authorization"] || "";
    const m = /^Bearer\s+(.+)$/i.exec(h);
    const code = m ? normalizeCode(m[1]) : "";
    return CODE_RE.test(code) ? code : null;
}

// ---------- sync ----------
function cleanItem(it, nowMs) {
    if (!it || typeof it.key !== "string" || !SLUG_RE.test(it.key)) return null;
    const updatedAt = Number(it.updatedAt);
    if (!Number.isFinite(updatedAt) || updatedAt <= 0) return null;
    return {
        slug: it.key,
        name: String(it.name || "").slice(0, 200),
        hiddenAt: Number(it.hiddenAt) || updatedAt,
        // Clamp so a wrong device clock can't win every future conflict.
        updatedAt: Math.min(updatedAt, nowMs + 5 * 60 * 1000),
        deleted: !!it.deleted,
    };
}

async function handleSync(event, { db, now }, method) {
    const code = bearerCode(event.headers);
    if (!code) return json(401, { error: "missing or malformed sync code" });
    const pk = hashCode(code);

    let items = [];
    let since = 0;
    if (method === "POST") {
        if (Buffer.byteLength(event.body || "", "utf8") > MAX_BODY_BYTES) return json(413, { error: "too large" });
        let body;
        try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "bad json" }); }
        if (!Array.isArray(body.items) || body.items.length > MAX_PUSH_ITEMS) return json(400, { error: "bad items" });
        since = Number(body.since) || 0;
        const cleaned = body.items.map((i) => cleanItem(i, now()));
        if (cleaned.some((c) => c === null)) return json(400, { error: "invalid item" });
        items = cleaned;
    } else {
        since = Number((event.queryStringParameters || {}).since) || 0;
    }

    // Take the cursor before writing so a concurrent writer is never skipped.
    const cursor = now();
    if (items.length) {
        if ((await db.countStores(pk)) + items.length > MAX_STORES_PER_CODE) {
            return json(413, { error: "store limit reached for this sync code" });
        }
        await db.putStoresIfNewer(pk, items, cursor);
    }
    const changed = await db.queryStoresSince(pk, since);
    return json(200, {
        cursor,
        items: changed.map((s) => ({
            key: s.slug, name: s.name, hiddenAt: s.hiddenAt, updatedAt: s.updatedAt, deleted: !!s.deleted,
        })),
    });
}

export function createHandler(deps) {
    return async (event) => {
        try {
            const method = event.requestContext?.http?.method || "GET";
            const path = event.rawPath || "";
            event.headers = Object.fromEntries(
                Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
            );
            if (path.endsWith("/sync") && (method === "GET" || method === "POST")) return await handleSync(event, deps, method);
            return json(404, { error: "not found" });
        } catch (e) {
            console.error("handler error", e);
            return json(500, { error: "internal error" });
        }
    };
}
