(() => {
    // All site-specific DOM/URL knowledge lives in sites.js (EFHSite).
    const getCards = () => EFHSite.getCards();

    // ---------- storage (see storage.js) ----------
    let hiddenSet = new Set();

    async function loadHidden() {
        try {
            const list = await EFH.getAll();
            hiddenSet = new Set(list.map((x) => x.key));
        } catch (e) {
            console.error("[efh] load failed", e);
        }
    }

    async function addHidden(key, name) {
        try {
            await EFH.add(key, name);
            hiddenSet.add(key);
            return true;
        } catch (e) {
            console.error("[efh] save failed", e);
            alert("SeeFood: could not save (" + e.message + ")");
            return false;
        }
    }

    async function removeHidden(key) {
        try {
            await EFH.remove(key);
            hiddenSet.delete(key);
            return true;
        } catch (e) {
            console.error("[efh] remove failed", e);
            return false;
        }
    }

    // ---------- listing-card UI ----------
    function applyHiddenStateToCard(card) {
        const key = EFHSite.keyFromCard(card);
        if (!key) return;
        card.classList.toggle("efh-hidden", hiddenSet.has(key));
    }

    function injectCardButton(card) {
        if (card.querySelector(".efh-hide-btn")) return;
        const key = EFHSite.keyFromCard(card);
        if (!key) return;

        const btn = document.createElement("button");
        btn.className = "efh-hide-btn";
        btn.type = "button";
        btn.title = "Hide this store";
        btn.textContent = "✕";
        btn.addEventListener("click", async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const name = EFHSite.nameFromCard(card);
            if (await addHidden(key, name)) card.classList.add("efh-hidden");
        });
        card.appendChild(btn);
    }

    function processAllCards() {
        const cards = getCards();
        cards.forEach((card) => {
            card.classList.add("efh-card");
            injectCardButton(card);
            applyHiddenStateToCard(card);
        });
        if (EFHFilters.isLoaded()) EFHFilters.apply(cards);
    }

    // ---------- store-page UI ----------
    function setPageButtonState(btn, isHidden) {
        btn.dataset.hidden = isHidden ? "true" : "false";
        const icon = document.createElement("span");
        icon.className = "efh-icon";
        icon.textContent = isHidden ? "↺" : "✕";
        const label = document.createElement("span");
        label.textContent = isHidden ? "Unhide store" : "Hide store";
        btn.replaceChildren(icon, label);
        btn.title = isHidden
            ? "Remove this store from your hidden list"
            : "Hide this store from listings";
    }

    function injectStorePageButton() {
        if (!EFHSite.isStorePage()) return;
        const key = EFHSite.currentKey();
        if (!key) return;

        const title = EFHSite.getStoreTitle();
        if (!title) return;
        if (title.parentElement.querySelector(".efh-page-hide-btn")) return;

        const btn = document.createElement("button");
        btn.className = "efh-page-hide-btn";
        btn.type = "button";
        setPageButtonState(btn, hiddenSet.has(key));

        btn.addEventListener("click", async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const name = (title.textContent || "").trim();
            if (hiddenSet.has(key)) {
                if (await removeHidden(key)) setPageButtonState(btn, false);
            } else {
                if (await addHidden(key, name)) setPageButtonState(btn, true);
            }
        });

        // Place the button right after the title
        title.insertAdjacentElement("afterend", btn);
    }

    function refreshStorePageButton() {
        const btn = document.querySelector(".efh-page-hide-btn");
        if (!btn) return;
        const key = EFHSite.currentKey();
        if (!key) return;
        setPageButtonState(btn, hiddenSet.has(key));
    }

    // ---------- reactive plumbing ----------
    chrome.storage.onChanged.addListener(async (changes, area) => {
        if (!EFH.isRelevantChange(changes, area)) return;
        await loadHidden();
        getCards().forEach(applyHiddenStateToCard);
        refreshStorePageButton();
    });

    // The site re-renders cards (React), which can drop our class/button, so
    // re-apply on any DOM or class change, debounced to one pass per frame.
    let scheduled = false;
    function scheduleRefresh() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            processAllCards();
            injectStorePageButton();
        });
    }
    const observer = new MutationObserver((mutations) => {
        // Ignore changes made inside our own filter panel.
        if (mutations.every((m) => m.target.closest?.(".efh-panel"))) return;
        scheduleRefresh();
    });
    EFHFilters.onChange(scheduleRefresh);

    // Re-evaluate when SPA navigation changes the URL
    let lastPath = location.pathname;
    setInterval(() => {
        if (location.pathname !== lastPath) {
            lastPath = location.pathname;
            injectStorePageButton();
            processAllCards();
        }
        processAllCards();
    }, 500);

    Promise.all([loadHidden(), EFHFilters.load()]).then(() => {
        processAllCards();
        injectStorePageButton();
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["class"],
        });
    });
})();
