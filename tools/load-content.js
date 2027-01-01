// SPDX-License-Identifier: GPL-3.0-or-later
// Lädt die Content-Scripts unter Node in der Reihenfolge aus manifest.json und gibt ihren
// Namensraum zurück – für die Tests. Die beiden letzten Dateien (dom.js, nogender.js)
// brauchen einen Browser und fehlen hier.
const path = require("node:path");

const root = path.join(__dirname, "..");
const BROWSER_ONLY = new Set(["browser-compat.js", "content/dom.js", "content/nogender.js"]);

function loadContent() {
  const files = require("../manifest.json").content_scripts[0].js.filter(f => !BROWSER_ONLY.has(f));
  for (const f of files) {
    const file = path.join(root, f);
    delete require.cache[file];      // jedes Mal frisch: settings.js liest `location` beim Laden
    require(file);
  }
  return globalThis.NOGENDER;
}

module.exports = { loadContent };
