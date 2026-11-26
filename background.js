// Background sync scheduler. Chromium runs this as a service worker, Firefox as
// an event page (build.js writes the matching manifest entry).
if (typeof importScripts === "function") importScripts("config.js", "storage.js", "sync.js");

const ALARM_PERIODIC = "efh-periodic";
const ALARM_SOON = "efh-soon";

function ensureAlarms() {
    chrome.alarms.get(ALARM_PERIODIC, (a) => {
        if (!a) chrome.alarms.create(ALARM_PERIODIC, { periodInMinutes: 15 });
    });
}

chrome.runtime.onInstalled.addListener(() => {
    ensureAlarms();
    EFHSync.syncNow();
});
chrome.runtime.onStartup.addListener(() => {
    ensureAlarms();
    EFHSync.syncNow();
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM_PERIODIC || alarm.name === ALARM_SOON) EFHSync.syncNow();
});

// A local hide/unhide schedules a push shortly after (debounced by the alarm).
chrome.storage.onChanged.addListener((changes, area) => {
    if (EFH.isRelevantChange(changes, area)) chrome.alarms.create(ALARM_SOON, { delayInMinutes: 0.5 });
});
