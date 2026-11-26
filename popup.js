const listEl = document.getElementById("list");
const emptyEl = document.getElementById("empty");
const countEl = document.getElementById("count");
const searchEl = document.getElementById("search");
const clearAllBtn = document.getElementById("clear-all");

let stores = [];

async function load() {
    try {
        stores = await EFH.getAll();
    } catch (e) {
        console.error(e);
    }
    render();
}

async function unhide(key) {
    try {
        await EFH.remove(key);
        stores = stores.filter((s) => s.key !== key);
    } catch (e) {
        alert("Could not unhide: " + e.message);
    }
    render();
}

function render() {
    const q = searchEl.value.trim().toLowerCase();
    const filtered = stores
        .filter((s) =>
            !q ||
            (s.name || "").toLowerCase().includes(q) ||
            s.key.toLowerCase().includes(q)
        )
        .sort((a, b) => (b.hiddenAt || 0) - (a.hiddenAt || 0));

    countEl.textContent = stores.length;
    listEl.innerHTML = "";
    emptyEl.hidden = stores.length !== 0;

    filtered.forEach((s) => {
        const li = document.createElement("li");
        const info = document.createElement("div");
        info.className = "name";
        const name = document.createElement("div");
        name.textContent = s.name || s.key;
        const key = document.createElement("div");
        key.className = "key";
        key.textContent = s.key;
        info.appendChild(name);
        info.appendChild(key);

        const btn = document.createElement("button");
        btn.textContent = "Unhide";
        btn.addEventListener("click", () => unhide(s.key));

        li.appendChild(info);
        li.appendChild(btn);
        listEl.appendChild(li);
    });
}

searchEl.addEventListener("input", render);
clearAllBtn.addEventListener("click", () => {
    if (stores.length === 0) return;
    if (!confirm(`Unhide all ${stores.length} stores?`)) return;
    EFH.remove(stores.map((s) => s.key))
        .then(() => { stores = []; render(); })
        .catch((e) => alert("Could not unhide: " + e.message));
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (EFH.isRelevantChange(changes, area)) load();
});

load();

// ---------- sync section ----------
const $ = (id) => document.getElementById(id);
let revealed = false;

function showError(msg) {
    $("sync-error").hidden = !msg;
    $("sync-error").textContent = msg || "";
}

const STATUS_TEXT = {
    active: "On",
    invalid: "Code not recognised",
    error: "Offline",
};

async function renderSync() {
    if (!EFHSync.enabled()) return; // dev build without a backend: keep section hidden
    $("sync").hidden = false;
    const st = await EFHSync.getState();
    const linked = !!st.code;
    $("sync-off").hidden = linked;
    $("sync-on").hidden = !linked;
    const badge = $("sync-badge");
    badge.textContent = linked ? STATUS_TEXT[st.status] || "" : "";
    badge.dataset.state = st.status || "";
    if (!linked) return;

    const pretty = EFHSync.format(st.code);
    $("sync-code").textContent = revealed ? pretty : pretty.slice(0, 4) + "-••••-••••-••••-••••";
    $("sync-reveal").textContent = revealed ? "Hide" : "Show";
    $("sync-status").textContent = st.lastSyncAt
        ? "Last synced " + new Date(st.lastSyncAt).toLocaleString()
        : "Not synced yet.";
}

async function runSync() {
    showError("");
    $("sync-now").disabled = true;
    const result = await EFHSync.syncNow();
    $("sync-now").disabled = false;
    if (result === "error") showError((await EFHSync.getState()).error || "Could not reach the server.");
    await load();
    await renderSync();
}

$("sync-start").addEventListener("click", async () => {
    showError("");
    await EFHSync.setCode(EFHSync.generateCode());
    await runSync();
});
$("sync-link").addEventListener("click", () => { $("sync-link-row").hidden = false; $("sync-code-input").focus(); });
$("sync-link-ok").addEventListener("click", async () => {
    try {
        await EFHSync.setCode($("sync-code-input").value);
        $("sync-code-input").value = "";
        await runSync();
    } catch (e) {
        showError(e.message);
    }
});
$("sync-reveal").addEventListener("click", () => { revealed = !revealed; renderSync(); });
$("sync-copy").addEventListener("click", async () => {
    const st = await EFHSync.getState();
    try { await navigator.clipboard.writeText(EFHSync.format(st.code)); $("sync-copy").textContent = "Copied"; }
    catch (_) { showError("Could not copy. Click Show and copy it by hand."); }
    setTimeout(() => ($("sync-copy").textContent = "Copy"), 1200);
});
$("sync-now").addEventListener("click", runSync);
$("sync-unlink").addEventListener("click", async () => {
    if (!confirm("Unlink this browser? Your hidden stores stay on this browser; syncing stops.")) return;
    await EFHSync.unlink();
    revealed = false;
    await renderSync();
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.efh_sync) renderSync();
});

renderSync();

if (EFH_CONFIG.supportUrl) {
    const a = $("support");
    a.href = EFH_CONFIG.supportUrl;
    a.hidden = false;
}
