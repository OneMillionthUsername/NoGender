// SPDX-License-Identifier: GPL-3.0-or-later
// Browser-Tests: laden das Add-on in Chromium und prüfen, was die Tests in test/ nicht
// abdecken – die Verarbeitung echter Seiten (content/dom.js), Umschalten und Popup.
// Ausführen mit `npm run test:browser` (einmalig vorher: npx playwright install chromium).
// Der Dateiname endet bewusst nicht auf .test.js, sonst liefe die Datei bei `npm test` mit.
const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const { chromiumManifest } = require("../tools/build-chromium.js");

const root = path.join(__dirname, "..");
const FILES = ["_locales", "icons", "content", "background.js", "browser-compat.js",
  "service-worker.js", "popup.html", "popup.js"];

const PAGE = `<!doctype html><meta charset="utf-8"><title>Lehrer:innen</title>
<meta name="description" content="Nutzer:innen">
<script type="application/ld+json">{ "name": "Lehrer:innen" }</script>
<p id="text">Die Lehrer:innen und Bürgerinnen und Bürger</p>
<p id="participle">Die Studierenden</p>
<p id="split">Lehrer<span>:</span>innen</p>
<p id="changed">Kund:innen</p>
<p id="markup">&lt;img src=x onerror="window.injected=1"&gt; Lehrer:innen</p>
<svg><text id="svg">Lehrer:innen</text></svg>
<input id="input" value="Lehrer:innen" placeholder="Nutzer:innen">
<textarea id="area">Lehrer:innen</textarea>
<div id="editable" contenteditable><b>Lehrer:innen</b></div>
<pre id="code">Lehrer:innen</pre>
<div id="host"></div>
<script>host.attachShadow({ mode: "open" }).innerHTML = "<p>Lehrer:innen</p>";</script>`;

// Eine Seite, die ihren Text sofort zurücksetzt, sobald ihn jemand ändert.
const STUBBORN = `<!doctype html><meta charset="utf-8"><p id="text">Lehrer:innen</p><script>
window.resets = 0;
new MutationObserver(() => {
  if (text.textContent !== "Lehrer:innen") { resets++; text.textContent = "Lehrer:innen"; }
}).observe(text, { characterData: true, childList: true, subtree: true });</script>`;

let dir, server, url, context, worker, page, errors;

const setConfig = config =>
  worker.evaluate(c => chrome.storage.local.set({ nogender_config: c }), config);

const waitForText = (selector, expected) =>
  page.waitForFunction(([s, e]) => document.querySelector(s)?.textContent === e,
    [selector, expected], { timeout: 10000 });

// Alles, was das Add-on auf PAGE verändert.
const snapshot = () => page.evaluate(() => {
  const content = id => document.getElementById(id).textContent;
  return {
    title: document.title,
    meta: document.querySelector("meta[name=description]").content,
    jsonLd: document.querySelector("script[type='application/ld+json']").textContent,
    text: content("text"),
    participle: content("participle"),
    split: content("split"),
    svg: content("svg"),
    placeholder: document.getElementById("input").placeholder,
    shadow: document.getElementById("host").shadowRoot.textContent,
  };
});

const ORIGINAL = {
  title: "Lehrer:innen",
  meta: "Nutzer:innen",
  jsonLd: '{ "name": "Lehrer:innen" }',
  text: "Die Lehrer:innen und Bürgerinnen und Bürger",
  participle: "Die Studierenden",
  split: "Lehrer:innen",
  svg: "Lehrer:innen",
  placeholder: "Nutzer:innen",
  shadow: "Lehrer:innen",
};
const REPLACED = {
  title: "Lehrer",
  meta: "Nutzer",
  jsonLd: '{"name":"Lehrer"}',
  text: "Die Lehrer und Bürger",
  participle: "Die Studenten",
  split: "Lehrer",
  svg: "Lehrer",
  placeholder: "Nutzer",
  shadow: "Lehrer",
};

// Wartet, bis die Seite den erwarteten Stand hat; sonst zeigt assert den Unterschied.
async function expectPage(expected) {
  const deadline = Date.now() + 10000;
  let actual;
  do {
    actual = await snapshot();
    if (JSON.stringify(actual) === JSON.stringify(expected)) return;
    await page.waitForTimeout(50);
  } while (Date.now() < deadline);
  assert.deepEqual(actual, expected);
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "nogender-e2e-"));
  for (const f of FILES) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(chromiumManifest(manifest)));

  server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(req.url === "/stubborn" ? STUBBORN : PAGE);
  });
  await new Promise(resolve => server.listen(0, "localhost", resolve));
  url = `http://localhost:${server.address().port}`;

  context = await chromium.launchPersistentContext("", {
    channel: "chromium",     // der reine Headless-Build lädt keine Erweiterungen
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
});

after(async () => {
  await context?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await setConfig({});
  errors = [];
  page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
});

afterEach(async () => {
  await page.close();
  assert.deepEqual(errors, []);
});

test("Seite: Text, Attribute, Metadaten, SVG und Shadow DOM werden ersetzt", async () => {
  await expectPage(REPLACED);
});

test("Eingabefelder, bearbeitbare Bereiche und Code bleiben unberührt", async () => {
  await expectPage(REPLACED);
  assert.deepEqual(await page.evaluate(() => [
    document.getElementById("input").value, document.getElementById("area").value,
    document.getElementById("editable").textContent, document.getElementById("code").textContent,
  ]), ["Lehrer:innen", "Lehrer:innen", "Lehrer:innen", "Lehrer:innen"]);
});

test("Ersetzter Text wird nie als HTML ausgeführt", async () => {
  await waitForText("#markup", '<img src=x onerror="window.injected=1"> Lehrer');
  assert.equal(await page.evaluate(() => window.injected), undefined);
  assert.equal(await page.locator("#markup img").count(), 0);
});

test("Nachgeladener Inhalt wird ersetzt", async () => {
  await expectPage(REPLACED);
  await page.evaluate(() => {
    const p = document.createElement("p");
    p.id = "late";
    p.textContent = "Kolleg:innen";
    document.body.append(p);
  });
  await waitForText("#late", "Kollegen");
});

test("Aus- und Einschalten: ohne Neuladen, Eingaben und Änderungen der Seite bleiben", async () => {
  await expectPage(REPLACED);
  await page.fill("#input", "meine Eingabe");
  await page.evaluate(() => {
    window.notReloaded = true;
    document.getElementById("changed").firstChild.nodeValue = "Neu von der Seite";
  });

  await setConfig({ enabled: false });
  await expectPage(ORIGINAL);
  assert.equal(await page.textContent("#changed"), "Neu von der Seite");

  await setConfig({ enabled: true });
  await expectPage(REPLACED);
  assert.equal(await page.inputValue("#input"), "meine Eingabe");
  assert.equal(await page.evaluate(() => window.notReloaded), true);
});

test("Partizipien und Doppelnennungen lassen sich einzeln umschalten", async () => {
  await expectPage(REPLACED);
  await setConfig({ participles: false });
  await expectPage({ ...REPLACED, participle: ORIGINAL.participle });
  await setConfig({ doublets: false });
  await expectPage({ ...REPLACED, text: "Die Lehrer und Bürgerinnen und Bürger" });
});

test("Popup: Ausschlussliste nimmt localhost, Ports und Umlaute an", async () => {
  await expectPage(REPLACED);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  const add = async (input, message) => {
    await popup.fill("#domainInput", input);
    await popup.click("#addBtn");
    await popup.waitForFunction(m => document.getElementById("toast").textContent === m, message,
      { timeout: 10000 });
  };
  await add("https://Müller.de:8080/pfad?a=b", "✓ xn--mller-kva.de gespeichert.");
  await add("HTTPS://www.Example.com", "✓ example.com gespeichert.");
  await add("tippfehler", "Ungültige Domain: tippfehler");
  await add("a b.de", "Ungültige Domain: a b.de");
  await add("localhost:3000", "✓ localhost gespeichert.");
  await popup.close();

  await expectPage(ORIGINAL);          // wirkt sofort …
  await page.reload();
  await page.waitForTimeout(500);      // … und nach dem Neuladen
  await expectPage(ORIGINAL);
});

test("Schleifenschutz: Streit mit der Seite um denselben Text wird gebremst", async () => {
  await page.goto(url + "/stubborn");
  await page.waitForFunction(() => window.resets >= 5, null, { timeout: 10000 });
  await page.waitForTimeout(3000);     // ohne Bremse: rund 60 pro Sekunde
  const resets = await page.evaluate(() => window.resets);
  assert.ok(resets <= 40, `${resets}-mal zurückgesetzt`);
});

test("Viele Elemente auf einmal frieren die Seite nicht ein", async () => {
  await expectPage(REPLACED);
  const ms = await page.evaluate(async () => {
    const box = document.createElement("div");
    document.body.append(box);
    await new Promise(r => setTimeout(r, 100));
    for (let i = 0; i < 20000; i++) {
      const p = document.createElement("p");
      p.textContent = "Lehrer:innen " + i;
      box.append(p);
    }
    const start = performance.now();
    while (box.lastChild.textContent.includes(":") && performance.now() - start < 30000) {
      await new Promise(r => setTimeout(r, 20));
    }
    return performance.now() - start;
  });
  // Üblich ist rund 1 s; mit quadratischer Laufzeit wären es weit über 10 s.
  assert.ok(ms < 8000, `${Math.round(ms)} ms`);
});
