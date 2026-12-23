// SPDX-License-Identifier: GPL-3.0-or-later
// Baut das Paket für Chrome Web Store und Edge Add-ons. Beide lehnen Manifest-Einträge
// ab, die nur Firefox braucht (background.scripts); der Quelltext ist sonst identisch.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function chromiumManifest(manifest) {
  const result = { ...manifest, background: { service_worker: manifest.background.service_worker } };
  delete result.browser_specific_settings;
  return result;
}

if (require.main === module) {
  const root = path.join(__dirname, "..");
  const readJson = f => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
  const ignored = new Set([...readJson("package.json").webExt.ignoreFiles, "node_modules"]);
  const manifest = chromiumManifest(readJson("manifest.json"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nogender-chromium-"));
  try {
    for (const name of fs.readdirSync(root)) {
      if (name.startsWith(".") || name.endsWith(".zip") || ignored.has(name)) continue;
      fs.cpSync(path.join(root, name), path.join(tmp, name), { recursive: true });
    }
    fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    execFileSync(process.execPath, [
      path.join(root, "node_modules/web-ext/bin/web-ext.js"), "build", "--no-config-discovery",
      `--source-dir=${tmp}`, `--artifacts-dir=${path.join(root, "web-ext-artifacts")}`,
      `--filename=nogender-chromium-${manifest.version}.zip`, "--overwrite-dest",
    ], { stdio: "inherit" });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { chromiumManifest };
