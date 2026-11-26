# SeeFood

A small browser extension that hides and filters restaurants on **e-food.gr** and **Wolt** — so the stores you dislike, or that don't meet your standards, stop showing up in the listings.

No account, no tracking, no build step needed to install. Everything is stored locally in your browser. An optional sync code lets you carry your hidden list between devices.

---

## Install in Chrome

The extension isn't distributed through the Chrome Web Store, so you install it as an unpacked extension. It takes about a minute.

### 1. Download the code

**Option A — Clone with Git**

```bash
git clone https://github.com/Havoc24k/efood-filter.git
```

**Option B — Download as ZIP**

On the repository page click **Code → Download ZIP**, then unpack it somewhere you'll keep it (for example `~/extensions/efood-filter`). Chrome reads the extension from this folder, so don't delete or move it later.

### 2. Load it into Chrome

1. Open `chrome://extensions` in a new tab.
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select the project folder — the one that contains `manifest.json`. In the cloned repo that's the repository root.
5. The SeeFood card appears in the list. Pin it to the toolbar via the puzzle-piece icon so it's one click away.

### 3. Try it

Open [e-food.gr](https://www.e-food.gr) or [wolt.com](https://wolt.com). Store cards now carry a small **✕** button on their top corner, and the filters panel is docked at the bottom-left of the page.

### Updating

Pull the latest code (`git pull`) or replace the folder contents, then press the **reload** icon (↻) on the SeeFood card in `chrome://extensions`. Also refresh any open e-food/Wolt tab, because the content script only re-injects on page load.

### Other browsers

- **Edge / Brave / Opera** — same steps, at their own `edge://extensions` or `brave://extensions` page.
- **Firefox** — run `node build.js` and load `dist/firefox/manifest.json` as a temporary add-on via `about:debugging → This Firefox → Load Temporary Add-on`. Temporary add-ons disappear when Firefox restarts, unless the extension is signed.

---

## What it does

### Hide a store, everywhere

Click the **✕** on any store card and it disappears from the listings. On a store's own page there is a **Hide / Unhide** button next to the title. Hidden stores stay hidden across visits, reloads and search pages, until you unhide them.

The popup (toolbar icon) is the management view:

- Every hidden store, newest first, showing its name and internal key.
- A search box to filter that list by name.
- An **Unhide** button per store, and an **Unhide all** action for a full reset.

### Filter by what matters

The bottom-left panel filters every card on the listing page by:

- **Rating** — minimum score (e-food is /5, Wolt is /10).
- **Reviews** — minimum number of reviews (e-food only, since Wolt doesn't expose it).
- **Delivery fee** — maximum fee. Cards with an unknown fee are kept visible rather than guessed at.
- **Category** — a single e-food category, when the listing exposes one.
- **Delivery time** — maximum ETA (Wolt, when shown).

Filters are combined (a card must pass all of them to show) and are saved per site, so e-food and Wolt keep separate preferences. Promo tiles and other cards whose data can't be read are never filtered out.

The clearing/hiding and filtering are independent: a hidden store is gone for good; a filtered store just doesn't match your current settings, so loosening a filter brings it back.

### Optional: sync across devices

Free and account-free. In the popup, open the sync section, generate a **sync code**, then enter that same code on your other browser or device. That code is the only thing that links the two — the server stores only a hash of it and your hidden-store list, nothing identifying.

Merging is per store by most-recent change, so unhiding on one device propagates too. If you never generate a code, the extension runs completely offline.

### Donations

If you want to support the work, there's a link in the popup. Nothing in the extension is gated behind it.

---

## Privacy

- Hidden stores and filter settings live in `chrome.storage.local` in your own browser.
- The extension reads the store cards on e-food.gr and Wolt to render its buttons and apply filters. Nothing is sent anywhere unless you explicitly opt into sync.
- No analytics, no ads, no third-party scripts.

See [PRIVACY.md](PRIVACY.md) for details.

---

## Troubleshooting

**Nothing appears on the site.**
Refresh the tab after installing or reloading the extension — the script only runs on page load. If it still fails, the site's HTML probably changed; the selectors in `sites.js` need updating.

**The ✕ buttons are gone after a site redesign.**
Same cause. Site-specific selectors are isolated in `sites.js`, so a fix usually means updating one adapter rather than the core logic.

**I hid a store by accident.**
Open the popup, find it in the list, press the unhide button.

**Losing my list.**
Your data lives in your browser profile. Clearing site/extension data or removing the extension erases it. Generate a sync code beforehand if you want it recoverable, or keep a copy of the profile.

---

## For developers

Plain HTML/CSS/JS, Manifest V3, no dependencies or build step for Chromium — the folder is loaded directly.

```
content.js    card buttons, store-page button, SPA re-render handling
filters.js    filter panel and card parsing
sites.js      per-site adapters (selectors, store keys, text parsing)
storage.js    local-first storage, one key per store
sync.js       opt-in sync via a generated code
background.js chrome.alarms-driven sync scheduling
popup.*       the toolbar popup UI
backend/      optional sync server (Lambda + DynamoDB + Terraform)
```

`node build.js` produces `dist/seefood-chromium-v<version>.zip` and `dist/seefood-firefox-v<version>.zip` for store submission or manual distribution.

See [CLAUDE.md](CLAUDE.md) for a deeper architecture walkthrough.

## License

No license file is included yet — all rights reserved by the author until one is added.
