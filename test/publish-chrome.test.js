const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { parseKey, publishToChrome } = require("../tools/publish-chrome.js");

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = {
  client_email: "upload@test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
};
const ITEM = "/v2/publishers/p1/items/i1";

// Nachgestellte Google-API. `submitted`: Zustand der zuletzt eingereichten Version.
async function withApi({ submitted, denied = false }, run) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", c => chunks.push(c)).on("end", () => {
      calls.push({ route: `${req.method} ${req.url}`, headers: req.headers, body: Buffer.concat(chunks) });
      const uploaded = calls.some(c => c.route.endsWith(":upload"));
      if (req.url === "/token") return res.end(JSON.stringify({ access_token: "t1" }));
      if (denied) { res.writeHead(403); return res.end("denied"); }
      if (req.url.endsWith(":upload")) return res.end(JSON.stringify({ uploadState: "IN_PROGRESS" }));
      if (req.url.endsWith(":publish")) return res.end(JSON.stringify({ state: "PENDING_REVIEW" }));
      res.end(JSON.stringify({
        ...(submitted && { submittedItemRevisionStatus: { state: submitted } }),
        ...(uploaded && { lastAsyncUploadState: "SUCCEEDED" }),
      }));
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const api = `http://127.0.0.1:${server.address().port}`;
  try {
    await run({
      zip: Buffer.from("PK-test"), publisherId: "p1", itemId: "i1", key, api,
      tokenUrl: `${api}/token`, interval: 1, attempts: 5, log: () => {},
    }, calls);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

test("Chrome: Paket wird hochgeladen, abgewartet und eingereicht", () => withApi({}, async (opts, calls) => {
  await publishToChrome(opts);
  assert.deepEqual(calls.map(c => c.route), [
    "POST /token", `GET ${ITEM}:fetchStatus`, `POST /upload${ITEM}:upload`,
    `GET ${ITEM}:fetchStatus`, `POST ${ITEM}:publish`,
  ]);
  assert.equal(calls[2].body.toString(), "PK-test");
  for (const c of calls.slice(1)) assert.equal(c.headers.authorization, "Bearer t1");

  const [head, claims, signature] = new URLSearchParams(calls[0].body.toString()).get("assertion").split(".");
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(signature, "base64url")));
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).iss, key.client_email);
}));

test("Chrome: Zugangsprüfung und laufende Prüfung laden nichts hoch", async () => {
  await withApi({ submitted: "PENDING_REVIEW" }, async (opts, calls) => {
    await publishToChrome({ ...opts, zip: null });
    await assert.rejects(publishToChrome(opts), /noch in Prüfung/);
    assert.ok(calls.every(c => !/:(upload|publish)$/.test(c.route)));
  });
});

test("Chrome: falsche Zugangsdaten werden verständlich gemeldet", async () => {
  await withApi({ denied: true }, opts => assert.rejects(publishToChrome(opts), /HTTP 403.*Zugangsdaten/));
  assert.throws(() => parseKey("kein json"), /vollständigen Inhalt/);
  assert.throws(() => parseKey('{"client_email":"x"}'), /vollständigen Inhalt/);
});
