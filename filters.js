// Listing filters: parse each store card into a record (via the site adapter in
// sites.js), then show/hide cards by combining all active filters (AND). Cards
// removed by a filter get "efh-filtered"; stores hidden by hand keep "efh-hidden".
const EFHFilters = (() => {
    // e-food keeps its original key so existing settings survive; other sites get their own.
    const STORE_KEY = EFHSite.id === "efood" ? "efh_filters" : "efh_filters_" + EFHSite.id;
    const DEFAULTS = { minReviews: "", maxFee: "", minRating: "", maxEta: "", category: "" };
    let filters = { ...DEFAULTS };
    let collapsed = false;
    let panel = null;
    let loaded = false;

    const num = (s) => parseFloat(String(s).replace(",", "."));
    const parsedNum = (v) => {
        const n = num(v);
        return v === "" || Number.isNaN(n) ? null : n;
    };

    // ---------- filtering ----------
    function matches(rec) {
        // Cards we couldn't read (e.g. promo tiles) are left alone.
        if (!rec.known) return true;
        const has = (f) => EFHSite.fields.includes(f);
        const minReviews = has("minReviews") ? parsedNum(filters.minReviews) : null;
        const minRating = has("minRating") ? parsedNum(filters.minRating) : null;
        const maxFee = has("maxFee") ? parsedNum(filters.maxFee) : null;
        const maxEta = has("maxEta") ? parsedNum(filters.maxEta) : null;

        if (minReviews !== null && rec.reviews < minReviews) return false;
        if (minRating !== null && (rec.rating === null || rec.rating < minRating)) return false;
        // Unknown fee / ETA is kept visible rather than guessed.
        if (maxFee !== null && rec.fee !== null && rec.fee > maxFee) return false;
        if (maxEta !== null && rec.etaMax !== null && rec.etaMax > maxEta) return false;
        if (has("category") && filters.category && rec.category !== filters.category) return false;
        return true;
    }

    function apply(cards) {
        if (!cards.length) {
            if (panel) { panel.remove(); panel = null; }
            return;
        }
        ensurePanel();
        const categories = new Set();
        let shown = 0, total = 0;
        cards.forEach((card) => {
            const rec = EFHSite.parse(card);
            if (rec.category) categories.add(rec.category);
            const ok = matches(rec);
            card.classList.toggle("efh-filtered", !ok);
            if (!card.classList.contains("efh-hidden")) {
                total++;
                if (ok) shown++;
            }
        });
        if (EFHSite.fields.includes("category")) updateCategories(categories);
        const status = panel.querySelector(".efh-status");
        const text = `Showing ${shown} of ${total} loaded`;
        if (status.textContent !== text) status.textContent = text;
    }

    // ---------- panel ----------
    const FIELD_DEFS = {
        minReviews: () => ["Min reviews", { step: "50", placeholder: "e.g. 1000" }],
        maxFee: () => ["Max delivery fee (€)", { step: "0.25", placeholder: "e.g. 1" }],
        minRating: () => [
            `Min rating (out of ${EFHSite.ratingMax})`,
            { step: "0.1", max: String(EFHSite.ratingMax), placeholder: EFHSite.ratingPlaceholder },
        ],
        maxEta: () => ["Max delivery time (min)", { step: "5", placeholder: "e.g. 30" }],
    };

    function field(name) {
        const [labelText, attrs] = FIELD_DEFS[name]();
        const wrap = document.createElement("label");
        wrap.className = "efh-field";
        const span = document.createElement("span");
        span.textContent = labelText;
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.inputMode = "decimal";
        input.dataset.name = name;
        Object.assign(input, attrs);
        input.value = filters[name];
        input.addEventListener("input", () => {
            filters[name] = input.value;
            persist();
            refresh();
        });
        wrap.append(span, input);
        return wrap;
    }

    function ensurePanel() {
        if (panel && document.body.contains(panel)) return;
        panel = document.createElement("div");
        panel.className = "efh-panel";
        panel.dataset.collapsed = collapsed ? "true" : "false";

        const head = document.createElement("button");
        head.type = "button";
        head.className = "efh-panel-head";
        head.textContent = "Filters";
        head.addEventListener("click", () => {
            collapsed = !collapsed;
            panel.dataset.collapsed = collapsed ? "true" : "false";
            persist();
        });

        const body = document.createElement("div");
        body.className = "efh-panel-body";
        EFHSite.fields.filter((f) => FIELD_DEFS[f]).forEach((f) => body.append(field(f)));

        if (EFHSite.fields.includes("category")) {
            const catWrap = document.createElement("label");
            catWrap.className = "efh-field";
            const catSpan = document.createElement("span");
            catSpan.textContent = "Category";
            const sel = document.createElement("select");
            sel.className = "efh-category";
            sel.addEventListener("change", () => {
                filters.category = sel.value;
                persist();
                refresh();
            });
            catWrap.append(catSpan, sel);
            body.append(catWrap);
        }

        const status = document.createElement("div");
        status.className = "efh-status";

        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "efh-reset";
        reset.textContent = "Reset filters";
        reset.addEventListener("click", () => {
            filters = { ...DEFAULTS };
            body.querySelectorAll("input").forEach((i) => (i.value = ""));
            persist();
            refresh();
        });

        body.append(status, reset);
        panel.append(head, body);
        document.body.appendChild(panel);
    }

    let lastCategories = "";
    function updateCategories(set) {
        const sel = panel.querySelector(".efh-category");
        if (!sel) return;
        if (filters.category) set.add(filters.category);
        const list = [...set].sort((a, b) => a.localeCompare(b, "el"));
        const sig = list.join("|") + "#" + filters.category;
        if (sig === lastCategories && sel.options.length) return;
        lastCategories = sig;
        sel.textContent = "";
        sel.add(new Option("All", ""));
        list.forEach((c) => sel.add(new Option(c, c)));
        sel.value = filters.category;
    }

    // ---------- persistence ----------
    function persist() {
        chrome.storage.local.set({ [STORE_KEY]: { filters, collapsed } });
    }

    function load() {
        return new Promise((resolve) => {
            chrome.storage.local.get([STORE_KEY], (res) => {
                const saved = res[STORE_KEY];
                if (saved) {
                    filters = { ...DEFAULTS, ...saved.filters };
                    collapsed = !!saved.collapsed;
                }
                loaded = true;
                resolve();
            });
        });
    }

    let refresh = () => {};
    function onChange(fn) { refresh = fn; }

    return { apply, load, onChange, isLoaded: () => loaded };
})();
