// SPDX-License-Identifier: GPL-3.0-or-later
// Lädt ein Paket bei Microsoft Edge Add-ons hoch und reicht es zur Prüfung ein.
// Aufruf: node tools/publish-edge.js <paket.zip>
// Umgebung: EDGE_PRODUCT_ID, EDGE_CLIENT_ID, EDGE_API_KEY
// API: https://learn.microsoft.com/microsoft-edge/extensions/update/api/using-addons-api
const fs = require("node:fs");

const API = "https://api.addons.microsoftedge.microsoft.com";
const NOTES =
  'Open any German page containing "Lehrer:innen" or "Ärzt:innen". The text changes to ' +
  '"Lehrer" and "Ärzte". No account is needed. Click the toolbar icon to switch the ' +
  "extension off or exclude the current site.";

const HINTS = {
  InProgressSubmission: "Die vorige Version ist noch in Prüfung. Diesen Job danach erneut starten.",
  NoModulesUpdated: "Das Paket enthält nichts Neues.",
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function publishToEdge({
  zip, productId, clientId, apiKey, api = API, interval = 5000, attempts = 60, log = console.log,
}) {
  const base = `${api}/v1/products/${encodeURIComponent(productId)}/submissions`;

  async function request(url, options = {}) {
    const resp = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `ApiKey ${apiKey}`, "X-ClientID": clientId },
      signal: AbortSignal.timeout(60_000),
    });
    if (resp.ok) return resp;
    const hint = resp.status === 401 || resp.status === 403
      ? " Zugangsdaten prüfen – der API-Schlüssel läuft regelmäßig ab." : "";
    throw new Error(`Edge antwortet mit HTTP ${resp.status}.${hint} ${(await resp.text()).slice(0, 500)}`.trim());
  }

  // Beide Schritte laufen bei Microsoft asynchron: Der Location-Header nennt den Vorgang.
  async function run(label, url, options, statusUrl) {
    log(`${label} …`);
    const location = (await request(url, { method: "POST", ...options })).headers.get("location");
    const operation = location?.split("/").filter(Boolean).pop();
    if (!operation) throw new Error(`${label}: Edge hat keine Vorgangsnummer geliefert.`);
    for (let i = 0; i < attempts; i++) {
      await sleep(interval);
      const result = await (await request(`${statusUrl}/${operation}`)).json();
      if (result.status === "Succeeded") return log(result.message || "OK");
      if (result.status !== "InProgress") {
        throw new Error([`${label} fehlgeschlagen:`, HINTS[result.errorCode], result.errorCode,
          result.message, result.errors && JSON.stringify(result.errors)].filter(Boolean).join(" "));
      }
    }
    throw new Error(`${label}: Edge ist nach der Wartezeit noch nicht fertig.`);
  }

  await run("Paket hochladen", `${base}/draft/package`,
    { body: zip, headers: { "Content-Type": "application/zip" } }, `${base}/draft/package/operations`);
  await run("Zur Prüfung einreichen", base,
    { body: JSON.stringify({ notes: NOTES }), headers: { "Content-Type": "application/json" } },
    `${base}/operations`);
}

if (require.main === module) {
  const { EDGE_PRODUCT_ID: productId, EDGE_CLIENT_ID: clientId, EDGE_API_KEY: apiKey } = process.env;
  const file = process.argv[2];
  (async () => {
    if (!file) throw new Error("Aufruf: node tools/publish-edge.js <paket.zip>");
    if (!productId || !clientId || !apiKey) {
      throw new Error("EDGE_PRODUCT_ID, EDGE_CLIENT_ID und EDGE_API_KEY müssen gesetzt sein.");
    }
    await publishToEdge({ zip: fs.readFileSync(file), productId, clientId, apiKey });
  })().catch(err => {
    console.error(process.env.GITHUB_ACTIONS ? `::error::${err.message.replace(/\s*\n\s*/g, " ")}` : err.message);
    process.exitCode = 1;
  });
}

module.exports = { publishToEdge };
