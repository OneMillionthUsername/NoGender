const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { amoMetadata, releaseNotes } = require("../tools/amo-metadata.js");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("Versionshinweise enthalten nur den Abschnitt der gesuchten Version", () => {
  const log = "# Changelog\n## 1.1.0 (2026-01-02)\n\nNeu.\n\n### Neue Funktionen\n- A\n\n---\n\n## 1.0.0 (2026-01-01)\n\nAlt.\n";
  assert.equal(releaseNotes(log, "1.1.0"), "Neu.\n\n**Neue Funktionen**\n\n- A");
  assert.equal(releaseNotes(log, "1.0.0"), "Alt.");
  assert.throws(() => releaseNotes(log, "1.1"), /keinen Abschnitt/);
});

test("Das CHANGELOG beschreibt die aktuelle Manifest-Version", () => {
  const { version } = JSON.parse(read("manifest.json"));
  const meta = amoMetadata(read("CHANGELOG.md"), version);
  const { length } = meta.version.release_notes.de;
  assert.ok(length > 0 && length <= 3000, `AMO erlaubt höchstens 3000 Zeichen (${length})`);
  assert.deepEqual(meta.version.compatibility, ["firefox", "android"]);
});
