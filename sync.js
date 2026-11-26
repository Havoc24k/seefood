// Optional free sync. No accounts: a random "sync code" identifies the user's
// data on the server (only its hash is stored there). Local data always stays
// authoritative for offline use; sync merges per store by newest updatedAt.
const EFHSync = (() => {
    const STATE_KEY = "efh_sync";
    const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32
    const CODE_LEN = 20;
    const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{20}$/;
    const CURSOR_SAFETY_MS = 60 * 1000; // re-read a minute of history; merges are idempotent
    const CHUNK = 500;

    const enabled = () => !!(typeof EFH_CONFIG !== "undefined" && EFH_CONFIG.apiUrl);

    function normalize(raw) {
        return String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    }
    function format(code) {
        return code.match(/.{1,4}/g).join("-");
    }
    function generateCode() {
        const bytes = new Uint8Array(CODE_LEN);
        crypto.getRandomValues(bytes);
        // 256 is a multiple of 32, so the modulo is unbiased.
        return Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join("");
    }

    function getState() {
        return new Promise((resolve) => {
            chrome.storage.local.get([STATE_KEY], (res) => resolve(res[STATE_KEY] || {}));
        });
    }
    function setState(state) {
        return new Promise((resolve) => chrome.storage.local.set({ [STATE_KEY]: state }, resolve));
    }

    async function setCode(raw) {
        const code = normalize(raw);
        if (!CODE_RE.test(code)) throw new Error("That doesn't look like a valid sync code.");
        await setState({ code, since: 0, lastPushedAt: 0, status: "unknown" });
        return code;
    }
    async function unlink() {
        await setState({});
    }

    async function api(path, code, init = {}) {
        const res = await fetch(EFH_CONFIG.apiUrl.replace(/\/$/, "") + path, {
            ...init,
            headers: { authorization: "Bearer " + code, "content-type": "application/json" },
        });
        let body = null;
        try { body = await res.json(); } catch (_) { }
        return { status: res.status, body };
    }

    let running = null;
    function syncNow() {
        if (!running) running = doSync().finally(() => { running = null; });
        return running;
    }

    async function doSync() {
        const st = await getState();
        if (!enabled() || !st.code) return "off";
        const t0 = Date.now();
        try {
            const raw = await EFH.getAllRaw();
            const pending = raw
                .filter((x) => (x.updatedAt || 0) >= (st.lastPushedAt || 0))
                .map((x) => ({ key: x.key, name: x.name, hiddenAt: x.hiddenAt, updatedAt: x.updatedAt, deleted: !!x.deleted }));

            let cursor = null;
            const received = [];
            for (let i = 0; i === 0 || i < pending.length; i += CHUNK) {
                const r = await api("/sync", st.code, {
                    method: "POST",
                    body: JSON.stringify({ items: pending.slice(i, i + CHUNK), since: st.since || 0 }),
                });
                if (r.status === 401) return await finish(st, { status: "invalid" });
                if (r.status === 413) throw new Error("Sync limit reached for this code (too many stores).");
                if (r.status !== 200) throw new Error("server returned " + r.status);
                received.push(...r.body.items);
                cursor = r.body.cursor;
            }
            await EFH.applyRemote(received);
            return await finish(st, {
                status: "active",
                since: Math.max(0, cursor - CURSOR_SAFETY_MS),
                lastPushedAt: t0,
                lastSyncAt: Date.now(),
                error: null,
            });
        } catch (e) {
            await finish(st, { error: String(e.message || e) });
            return "error";
        }
    }

    // Re-read state before saving so a concurrent unlink/relink isn't overwritten.
    async function finish(prev, patch) {
        const cur = await getState();
        if (cur.code === prev.code) await setState({ ...cur, ...patch });
        return patch.status || "error";
    }

    return { enabled, getState, setCode, unlink, generateCode, format, syncNow };
})();
