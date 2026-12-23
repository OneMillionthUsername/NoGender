// SPDX-License-Identifier: GPL-3.0-or-later
// Gibt die Metadaten für `web-ext sign --amo-metadata` als JSON aus: Versionshinweise
// aus dem CHANGELOG-Abschnitt der aktuellen Version sowie die unterstützten Apps.
const fs = require("node:fs");
const path = require("node:path");

function releaseNotes(changelog, version) {
  const section = changelog.split(/^(?=## )/m)
    .find(s => s.startsWith(`## ${version} (`));
  if (!section) throw new Error(`CHANGELOG.md enthält keinen Abschnitt für ${version}.`);
  return section
    .replace(/^## .*\n/, "")
    .replace(/^---\s*$/m, "")
    .replace(/^### (.*)$/gm, "**$1**\n")
    .trim();
}

function amoMetadata(changelog, version) {
  return {
    version: {
      // Ohne diese Angabe gilt eine per API eingereichte Version nur für Desktop-Firefox.
      compatibility: ["firefox", "android"],
      release_notes: { de: releaseNotes(changelog, version) },
    },
  };
}

if (require.main === module) {
  const root = path.join(__dirname, "..");
  const read = f => fs.readFileSync(path.join(root, f), "utf8");
  const { version } = JSON.parse(read("manifest.json"));
  console.log(JSON.stringify(amoMetadata(read("CHANGELOG.md"), version), null, 2));
}

module.exports = { amoMetadata, releaseNotes };
