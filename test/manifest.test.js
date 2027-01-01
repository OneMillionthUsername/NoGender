const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { chromiumManifest } = require("../tools/build-chromium.js");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("Manifest unterstützt Firefox und Chromium-basierte Browser", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.minimum_chrome_version, "121");
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, "142.0");
  assert.equal(manifest.host_permissions, undefined);               // keine Netzanfragen
  const scripts = manifest.content_scripts[0].js;
  assert.equal(scripts[0], "browser-compat.js");
  assert.equal(scripts.at(-1), "content/nogender.js");
  // Jede Datei in content/ muss geladen werden, sonst fehlt ihr Teil im Browser.
  assert.deepEqual(scripts.slice(1).sort(), fs.readdirSync(path.join(root, "content")).map(f => "content/" + f).sort());
  assert.deepEqual(manifest.action.default_popup, "popup.html");
  assert.ok(manifest.background.scripts.includes("background.js"));
  assert.equal(manifest.background.service_worker, "service-worker.js");
  assert.ok(manifest.background.scripts.includes("browser-compat.js"));
  assert.ok(manifest.content_scripts[0].js.includes("browser-compat.js"));
  assert.equal(manifest.browser_action, undefined);
  const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  assert.ok(popup.includes('src="browser-compat.js"'));
  assert.ok(popup.indexOf('src="browser-compat.js"') < popup.indexOf('src="popup.js"'));
});

test("Browser-API-Kompatibilität ergänzt nur die fehlende browser-Namespace", () => {
  const source = fs.readFileSync(path.join(root, "browser-compat.js"), "utf8");
  const chromeContext = { chrome: { runtime: {} } };
  vm.runInNewContext(source, chromeContext);
  assert.equal(chromeContext.browser, chromeContext.chrome);

  const firefoxBrowser = {};
  const firefoxContext = { browser: firefoxBrowser, chrome: {} };
  vm.runInNewContext(source, firefoxContext);
  assert.equal(firefoxContext.browser, firefoxBrowser);
});

test("Chromium-Paket enthält keine Firefox-Einträge", () => {
  const chromium = chromiumManifest(manifest);
  assert.deepEqual(chromium.background, { service_worker: "service-worker.js" });
  assert.equal(chromium.browser_specific_settings, undefined);
  assert.equal(chromium.version, manifest.version);
  assert.deepEqual(chromium.content_scripts, manifest.content_scripts);
});

test("Store-Sprache ist Deutsch", () => {
  assert.equal(manifest.default_locale, "de");
  const messages = JSON.parse(fs.readFileSync(path.join(root, "_locales/de/messages.json"), "utf8"));
  for (const field of ["name", "description"]) {
    const key = /^__MSG_(\w+)__$/.exec(manifest[field])?.[1];
    assert.ok(messages[key]?.message, `${field}: Text fehlt in _locales/de`);
  }
});
