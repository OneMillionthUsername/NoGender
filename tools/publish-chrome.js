// SPDX-License-Identifier: GPL-3.0-or-later
// Lädt ein Paket in den Chrome Web Store hoch und reicht es zur Prüfung ein.
// Aufruf: node tools/publish-chrome.js <paket.zip>   hochladen und einreichen
//         node tools/publish-chrome.js --check       nur Zugangsdaten prüfen
// Umgebung: CHROME_PUBLISHER_ID, CHROME_ITEM_ID und CHROME_SERVICE_ACCOUNT_KEY
// (vollständiger Inhalt der JSON-Schlüsseldatei des Dienstkontos)
// API: https://developer.chrome.com/docs/webstore/using-api
const crypto = require("node:crypto");
const fs = require("node:fs");

const API = "https://chromewebstore.googleapis.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/chromewebstore";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(url, options, what) {
  const resp = await fetch(url, { ...options, signal: AbortSignal.timeout(120_000) });
  if (resp.ok) return resp.json();
  const hint = [400, 401, 403, 404].includes(resp.status)
    ? " Zugangsdaten, Publisher-ID und Item-ID prüfen." : "";
  throw new Error(`${what}: Google antwortet mit HTTP ${resp.status}.${hint} ${(await resp.text()).slice(0, 800)}`.trim());
}

// Das Dienstkonto weist sich mit einem selbst signierten JWT aus und erhält ein Zugriffstoken.
async function accessToken(key, tokenUrl) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600,
  })}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), key.private_key).toString("base64url");
  const { access_token: token } = await request(tokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  }, "Anmeldung");
  return token;
}

// Ohne `zip` wird nur der Status abgefragt – das prüft die Zugangsdaten.
async function publishToChrome({
  zip, publisherId, itemId, key, api = API, tokenUrl = TOKEN_URL,
  interval = 5000, attempts = 60, log = console.log,
}) {
  const headers = { Authorization: `Bearer ${await accessToken(key, tokenUrl)}` };
  const item = `v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}`;
  const fetchStatus = () => request(`${api}/${item}:fetchStatus`, { headers }, "Status abfragen");

  const status = await fetchStatus();
  const submitted = status.submittedItemRevisionStatus?.state;
  log(`Zugang in Ordnung. Veröffentlicht: ${status.publishedItemRevisionStatus?.state ?? "–"}, eingereicht: ${submitted ?? "–"}`);
  if (!zip) return;
  if (submitted === "PENDING_REVIEW") {
    throw new Error("Die vorige Version ist noch in Prüfung. Diesen Job danach erneut starten.");
  }

  log("Paket hochladen …");
  let { uploadState } = await request(`${api}/upload/${item}:upload`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/zip" }, body: zip,
  }, "Paket hochladen");
  for (let i = 0; uploadState === "IN_PROGRESS" && i < attempts; i++) {
    await sleep(interval);
    uploadState = (await fetchStatus()).lastAsyncUploadState;
  }
  if (uploadState !== "SUCCEEDED") throw new Error(`Paket hochladen fehlgeschlagen: ${uploadState}`);

  log("Zur Prüfung einreichen …");
  const { state, warningInfo } = await request(`${api}/${item}:publish`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  }, "Zur Prüfung einreichen");
  for (const w of warningInfo?.warnings ?? []) log(`Hinweis von Google: ${w.description ?? w.reason}`);
  if (state === "REJECTED" || state === "CANCELLED") throw new Error(`Einreichen fehlgeschlagen: ${state}`);
  log(`Eingereicht: ${state}`);
}

function parseKey(text) {
  let key = null;
  try {
    key = JSON.parse(text);
  } catch {
    // Kein JSON: Meldung unten
  }
  if (!key?.client_email || !key?.private_key) {
    throw new Error("CHROME_SERVICE_ACCOUNT_KEY muss den vollständigen Inhalt der JSON-Schlüsseldatei enthalten.");
  }
  return key;
}

if (require.main === module) {
  const {
    CHROME_PUBLISHER_ID: publisherId, CHROME_ITEM_ID: itemId, CHROME_SERVICE_ACCOUNT_KEY: keyText,
  } = process.env;
  const arg = process.argv[2];
  (async () => {
    if (!arg) throw new Error("Aufruf: node tools/publish-chrome.js <paket.zip> | --check");
    if (!publisherId || !itemId || !keyText) {
      throw new Error("CHROME_PUBLISHER_ID, CHROME_ITEM_ID und CHROME_SERVICE_ACCOUNT_KEY müssen gesetzt sein.");
    }
    const zip = arg === "--check" ? null : fs.readFileSync(arg);
    await publishToChrome({ zip, publisherId, itemId, key: parseKey(keyText) });
  })().catch(err => {
    console.error(process.env.GITHUB_ACTIONS ? `::error::${err.message.replace(/\s*\n\s*/g, " ")}` : err.message);
    process.exitCode = 1;
  });
}

module.exports = { parseKey, publishToChrome };
