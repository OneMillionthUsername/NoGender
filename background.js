// SPDX-License-Identifier: GPL-3.0-or-later
// Hintergrundskript: graut das Toolbar-Icon aus, wenn NoGender nichts verändert –
// global ausgeschaltet oder die Seite des Tabs ausgeschlossen.
//
// Der Zustand je Tab kommt vom Content-Script (Nachricht "nogender_status"), damit
// keine zusätzliche Berechtigung ("tabs") für die Tab-URL nötig ist. Für Tabs ohne
// Content-Script (about:-Seiten, neuer Tab …) gilt das globale Icon.
"use strict";

const ICON_ON  = { 48: "icons/iconng_48.png",     128: "icons/iconng_128.png" };
const ICON_OFF = { 48: "icons/iconng_48_off.png", 128: "icons/iconng_128_off.png" };

// tabId weglassen = globaler Standard. Auf Firefox für Android fehlt setIcon.
function showState(isActive, tabId) {
  const target = tabId === undefined ? {} : { tabId };
  try {
    browser.action.setIcon?.({ ...target, path: isActive ? ICON_ON : ICON_OFF })
      ?.catch(() => {});                       // Tab inzwischen geschlossen
    browser.action.setTitle?.({ ...target, title: isActive ? "NoGender" : "NoGender (inaktiv)" })
      ?.catch(() => {});
  } catch {}
}

function showGlobalState() {
  browser.storage.local.get("nogender_config").then(r => {
    showState(r.nogender_config?.enabled !== false);
  }).catch(() => {});
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "nogender_status" || sender.tab?.id === undefined) return;
  showState(!!msg.active, sender.tab.id);
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.nogender_config) showGlobalState();
});

// Bis 3.6.0 lagen hier Antworten von de.wiktionary.org; sie werden nicht mehr gebraucht.
browser.runtime.onInstalled.addListener(() => {
  browser.storage.local.get(null).then(all => {
    const old = Object.keys(all).filter(key => key.startsWith("nogender_wikt:"));
    if (old.length) return browser.storage.local.remove(old);
  }).catch(() => {});
});

showGlobalState();
