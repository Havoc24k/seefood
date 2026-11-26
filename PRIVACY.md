# Privacy Policy — SeeFood

_Last updated: 2026-11-19_

SeeFood ("the extension") lets you hide and filter stores on e-food.gr and
wolt.com. It is not affiliated with e-food.gr or Wolt. This document explains exactly what data the
extension handles.

## By default, everything stays on your device

The extension stores, in your browser's local extension storage:

- Your list of hidden stores: a store identifier taken from the store's URL on
  e-food.gr or wolt.com (e.g. `some-store-slug` or `wolt:some-store-slug`), the store's display name, and timestamps.
- Your filter settings (minimum reviews, maximum delivery fee, and so on).

Nothing is sent anywhere unless you turn on sync (below). There is no
analytics, telemetry, tracking, advertising or remote code. Filtering works by
reading the store cards already shown on the e-food.gr or Wolt page in your browser;
that page content is not stored or transmitted.

## Optional sync (off unless you enable it)

If you click "Enable sync" or enter a sync code, the extension sends your
hidden-stores list to the author's server so your other browsers can receive it.
What is sent and stored:

- Your hidden stores (identifier, name, timestamps; removed stores are kept as
  deletion markers for up to 90 days so other browsers learn about the removal).
- A sync code you hold. The server stores only a one-way hash of the code, not
  the code itself. The code is the only thing that identifies your data; there
  are no accounts, emails, or passwords.
- Standard request metadata (IP address, time) is processed by the hosting
  provider (Amazon Web Services, region eu-central-1) in its logs, which are
  kept for 14 days.

Data is used only to provide sync. It is not sold, shared or used for
advertising. If you lose your sync code it cannot be recovered.

## Permissions

- `storage`: save your hidden stores, filters and sync state.
- `alarms`: schedule background sync when sync is enabled.
- Access to `https://www.e-food.gr/*` and `https://wolt.com/*`: show the hide
  button and filter panel and hide store cards on those sites.

## Removing your data

- On your device: click "Unhide all" in the popup, or remove the extension.
- On the server: click "Unlink" in the popup to stop syncing, and contact the
  address below with your sync code to have the server copy deleted.

## Contact

Questions or deletion requests: thanospolitis@gmail.com
