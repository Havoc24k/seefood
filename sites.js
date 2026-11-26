// Per-site adapters. Everything that knows a delivery site's DOM or URL scheme
// lives here; content.js and filters.js only talk to `EFHSite`.
//
// Adapter shape:
//   id            short id, also used for the stored filter settings
//   fields        which filter inputs make sense for this site
//   ratingMax     rating scale (e-food 5, Wolt 10)
//   getCards()    -> Element[] of listing cards currently in the DOM
//   keyFromCard(card), nameFromCard(card)
//   isStorePage(), currentKey(), getStoreTitle()
//   parse(card)   -> { known, rating, reviews, fee, category, etaMax }
const EFHSite = (() => {
    const num = (s) => parseFloat(String(s).replace(",", "."));

    // Text of a card as lines. Text nodes sharing a parent are joined (React splits
    // "(1354)" into "(", "1354", ")"), and display:none cards still parse.
    function textLines(card) {
        const groups = [];
        let lastParent = null;
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = walker.nextNode())) {
            if (n.parentElement && n.parentElement.closest(".efh-hide-btn")) continue;
            if (n.parentElement === lastParent) groups[groups.length - 1] += n.nodeValue;
            else groups.push(n.nodeValue);
            lastParent = n.parentElement;
        }
        return groups.map((t) => (t || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    }

    const visible = (el) => el && el.offsetWidth > 0 && el.offsetHeight > 0;
    const parseEta = (lines) => {
        const m = lines.map((l) => /^(\d+)'?\s*[-–]\s*(\d+)/.exec(l)).find(Boolean);
        return m ? parseInt(m[2], 10) : null;
    };

    // ---------------- e-food.gr ----------------
    const efood = (() => {
        const CARD = ".card-1-0-shop";
        const LINK = 'a[href^="/delivery/"]';
        const TITLE = 'h1[class*="cc-title_"]';

        function keyFromHref(href) {
            if (!href) return null;
            try {
                const parts = new URL(href, location.origin).pathname.split("/").filter(Boolean);
                // The area segment varies ("menu", "kolonaki", "athina") for the same
                // store, so the slug alone is the stable identity.
                if (parts.length >= 3 && parts[0] === "delivery") return parts[2];
            } catch (_) { }
            return null;
        }

        return {
            id: "efood",
            fields: ["minReviews", "maxFee", "minRating", "maxEta", "category"],
            ratingMax: 5,
            ratingPlaceholder: "e.g. 4.5",
            getCards: () => Array.from(document.querySelectorAll(CARD)),
            keyFromCard(card) {
                const a = card.querySelector(LINK);
                return a ? keyFromHref(a.getAttribute("href")) : null;
            },
            nameFromCard(card) {
                const t = card.querySelector('[class*="cc-title_"]');
                if (t && t.textContent.trim()) return t.textContent.trim();
                const a = card.querySelector(LINK);
                return a ? a.textContent.trim().slice(0, 60) : "";
            },
            isStorePage() {
                const parts = location.pathname.split("/").filter(Boolean);
                return parts[0] === "delivery" && parts.length >= 3;
            },
            currentKey: () => keyFromHref(location.pathname),
            getStoreTitle: () => Array.from(document.querySelectorAll(TITLE)).find(visible) || null,

            // Cards come in several layouts, so read text rather than hashed classes.
            parse(card) {
                const lines = textLines(card);
                const all = lines.join("\n");
                const rec = { known: true, rating: null, reviews: 0, fee: null, category: "", etaMax: parseEta(lines) };

                const ri = lines.findIndex((l) => /^\d(?:[.,]\d)?$/.test(l));
                if (ri >= 0) rec.rating = num(lines[ri]);
                const vi = lines.findIndex((l) => /^\(\d+\)$/.test(l));
                if (vi >= 0) rec.reviews = parseInt(lines[vi].slice(1, -1), 10);

                if (/Δωρεάν delivery/i.test(all)) {
                    rec.fee = 0;
                } else {
                    const m = all.match(/Delivery\s+από\s+(\d+(?:[.,]\d+)?)\s*€/i);
                    if (m) rec.fee = num(m[1]);
                    else {
                        const f = lines.find((l) => /^(?:\S+\s+)?\d+(?:[.,]\d+)?\s*€$/.test(l));
                        if (f) rec.fee = num(f.match(/(\d+(?:[.,]\d+)?)\s*€$/)[1]);
                    }
                }

                const catEl = card.querySelector('[class*="cc-category_"]');
                if (catEl && catEl.textContent.trim()) {
                    rec.category = catEl.textContent.trim();
                } else {
                    const ei = lines.findIndex((l) => /^\d+'\s*-\s*\d+'/.test(l));
                    if (ei > 0) {
                        const c = lines[ei - 1];
                        if (!/^\(\d+\)$/.test(c) && !/^\d(?:[.,]\d)?$/.test(c) && !/€/.test(c)) rec.category = c;
                    }
                }
                return rec;
            },
        };
    })();

    // ---------------- wolt.com ----------------
    // Wolt's class names are generated, but data-test-id attributes are stable.
    // A card is the <li> around a venue title that links to a restaurant/venue page.
    const wolt = (() => {
        const VENUE_LINK = 'a[href*="/restaurant/"], a[href*="/venue/"]';
        const PATH_RE = /^\/[a-z]{2}(?:-[a-z]{2})?\/[a-z]{3}\/[^/]+\/(?:restaurant|venue)\/([^/?#]+)/i;

        function keyFromHref(href) {
            if (!href) return null;
            try {
                const m = PATH_RE.exec(new URL(href, location.origin).pathname);
                return m ? "wolt:" + m[1].toLowerCase() : null;
            } catch (_) { return null; }
        }
        const FEE_RE = /^€\s*\d+(?:[.,]\d+)?$|^\d+(?:[.,]\d+)?\s*€$/;

        return {
            id: "wolt",
            fields: ["maxFee", "maxEta", "minRating"],
            ratingMax: 10,
            ratingPlaceholder: "e.g. 8.5",
            getCards() {
                const cards = new Set();
                document.querySelectorAll('[data-test-id="venue-title"]').forEach((t) => {
                    const li = t.closest("li");
                    if (li && li.querySelector(VENUE_LINK)) cards.add(li);
                });
                return Array.from(cards);
            },
            keyFromCard(card) {
                const a = card.querySelector(VENUE_LINK);
                return a ? keyFromHref(a.getAttribute("href")) : null;
            },
            nameFromCard(card) {
                const t = card.querySelector('[data-test-id="venue-title"]');
                return t ? t.textContent.trim() : "";
            },
            isStorePage: () => PATH_RE.test(location.pathname),
            currentKey: () => keyFromHref(location.pathname),
            getStoreTitle() {
                const span = Array.from(document.querySelectorAll('[data-test-id="venue-hero.venue-title"]')).find(visible);
                return span ? span.closest("h1") || span : null;
            },
            // Wolt shows an ETA, a delivery fee and a rating out of 10 (no review count).
            parse(card) {
                const lines = textLines(card);
                const rec = { known: false, rating: null, reviews: 0, fee: null, category: "", etaMax: parseEta(lines) };
                const r = lines.find((l) => /^(?:10|\d)[.,]\d$/.test(l));
                if (r) rec.rating = num(r);
                const f = lines.find((l) => FEE_RE.test(l));
                if (f) rec.fee = num(f.replace("€", ""));
                // Promo tiles show only a title; don't filter what we can't measure.
                rec.known = rec.rating !== null || rec.fee !== null;
                return rec;
            },
        };
    })();

    return /(^|\.)wolt\.com$/.test(location.hostname) ? wolt : efood;
})();
