// Shared storage layer for the content script and the popup.
//
// Local-first: every hidden store lives under its own key "efh:<slug>" in
// chrome.storage.local as { name, hiddenAt, updatedAt, deleted? }.
//  - One key per store avoids read-modify-write races between tabs.
//  - Removals are stored as tombstones ({ deleted: true, updatedAt }) so a
//    future sync engine can tell "unhidden here" from "never seen here".
//
// Earlier versions kept the list in chrome.storage.sync; migrate() copies that
// data into local once (it does not delete anything from sync).
const EFH = (() => {
    const PREFIX = "efh:";
    const LEGACY_KEY = "efh_hidden_stores"; // v1.0: single array in sync
    const MIGRATED_KEY = "efh_migrated_v2";
    const local = chrome.storage.local;
    const sync = chrome.storage.sync;

    function slugOf(key) {
        return String(key || "").split("/").filter(Boolean).pop() || "";
    }

    function call(fn) {
        return new Promise((resolve, reject) => {
            fn((res) => {
                const err = chrome.runtime.lastError;
                if (err) reject(new Error(err.message));
                else resolve(res);
            });
        });
    }

    // Copy sync-storage data (v1.0 array and v1.1 per-store keys) into local,
    // keeping whichever record is newer. Idempotent.
    let migrating = null;
    function migrate() {
        if (!migrating) migrating = doMigrate().finally(() => { migrating = null; });
        return migrating;
    }

    async function doMigrate() {
        const flag = await call((cb) => local.get([MIGRATED_KEY], cb));
        if (flag[MIGRATED_KEY]) return;

        const [oldSync, current] = await Promise.all([
            call((cb) => sync.get(null, cb)),
            call((cb) => local.get(null, cb)),
        ]);
        const incoming = {};
        if (Array.isArray(oldSync[LEGACY_KEY])) {
            for (const x of oldSync[LEGACY_KEY]) {
                const slug = slugOf(x.key);
                if (!slug) continue;
                const t = x.hiddenAt || Date.now();
                incoming[PREFIX + slug] = { name: x.name || "", hiddenAt: t, updatedAt: t };
            }
        }
        for (const k of Object.keys(oldSync)) {
            if (!k.startsWith(PREFIX)) continue;
            const v = oldSync[k] || {};
            const t = v.hiddenAt || Date.now();
            incoming[k] = { name: v.name || "", hiddenAt: t, updatedAt: v.updatedAt || t };
        }
        const toWrite = { [MIGRATED_KEY]: true };
        for (const k of Object.keys(incoming)) {
            const have = current[k];
            if (!have || (have.updatedAt || 0) < incoming[k].updatedAt) toWrite[k] = incoming[k];
        }
        await call((cb) => local.set(toWrite, cb));
    }

    // Everything including tombstones, for the sync engine.
    async function getAllRaw() {
        try { await migrate(); } catch (e) { console.error("[efh] migration failed", e); }
        const all = await call((cb) => local.get(null, cb));
        return Object.keys(all)
            .filter((k) => k.startsWith(PREFIX))
            .map((k) => ({ key: k.slice(PREFIX.length), ...all[k] }));
    }

    // Visible hidden stores: Array<{ key: slug, name, hiddenAt }>
    async function getAll() {
        return (await getAllRaw()).filter((x) => !x.deleted);
    }

    const add = (slug, name) => {
        const now = Date.now();
        return call((cb) =>
            local.set({ [PREFIX + slug]: { name: name || "", hiddenAt: now, updatedAt: now } }, cb));
    };

    async function remove(slugs) {
        const list = [].concat(slugs);
        const keys = list.map((s) => PREFIX + s);
        const existing = await call((cb) => local.get(keys, cb));
        const now = Date.now();
        const tombstones = {};
        for (const k of keys) {
            tombstones[k] = { name: (existing[k] || {}).name || "", hiddenAt: (existing[k] || {}).hiddenAt || now, updatedAt: now, deleted: true };
        }
        await call((cb) => local.set(tombstones, cb));
    }

    // Merge records received from the sync server. Never bumps updatedAt, and
    // only overwrites a local record that is older.
    async function applyRemote(items) {
        if (!items.length) return 0;
        const keys = items.map((i) => PREFIX + i.key);
        const have = await call((cb) => local.get(keys, cb));
        const toWrite = {};
        for (const it of items) {
            const k = PREFIX + it.key;
            if (have[k] && (have[k].updatedAt || 0) >= it.updatedAt) continue;
            toWrite[k] = { name: it.name || "", hiddenAt: it.hiddenAt || it.updatedAt, updatedAt: it.updatedAt };
            if (it.deleted) toWrite[k].deleted = true;
        }
        if (Object.keys(toWrite).length) await call((cb) => local.set(toWrite, cb));
        return Object.keys(toWrite).length;
    }

    function isRelevantChange(changes, areaName) {
        return areaName === "local" && Object.keys(changes).some((k) => k.startsWith(PREFIX));
    }

    return { slugOf, getAll, getAllRaw, add, remove, applyRemote, isRelevantChange };
})();
