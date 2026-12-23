const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { publishToEdge } = require("../tools/publish-edge.js");

// Nachgestellte Edge-API; `publish` ist das Endergebnis des Einreichens.
async function withApi({ publish = { status: "Succeeded" }, unauthorized = false }, run) {
  const calls = [];
  let polls = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", c => chunks.push(c)).on("end", () => {
      calls.push({ route: `${req.method} ${req.url}`, headers: req.headers, body: Buffer.concat(chunks) });
      if (unauthorized) { res.writeHead(401); return res.end("Unauthorized"); }
      if (req.method === "POST") {
        res.writeHead(202, { location: req.url.endsWith("package") ? "op-upload" : "op-publish" });
        return res.end();
      }
      const upload = req.url.endsWith("op-upload");
      const result = upload && polls++ === 0 ? { status: "InProgress" }
        : upload ? { status: "Succeeded" } : publish;
      res.end(JSON.stringify(result));
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    await run({
      zip: Buffer.from("PK-test"), productId: "p1", clientId: "c1", apiKey: "k1", interval: 1,
      attempts: 5, log: () => {}, api: `http://127.0.0.1:${server.address().port}`,
    }, calls);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

test("Edge: Paket wird hochgeladen, abgewartet und eingereicht", () => withApi({}, async (opts, calls) => {
  await publishToEdge(opts);
  assert.deepEqual(calls.map(c => c.route), [
    "POST /v1/products/p1/submissions/draft/package",
    "GET /v1/products/p1/submissions/draft/package/operations/op-upload",
    "GET /v1/products/p1/submissions/draft/package/operations/op-upload",
    "POST /v1/products/p1/submissions",
    "GET /v1/products/p1/submissions/operations/op-publish",
  ]);
  assert.equal(calls[0].body.toString(), "PK-test");
  assert.equal(calls[0].headers["content-type"], "application/zip");
  assert.ok(JSON.parse(calls[3].body).notes.length > 0);
  for (const { headers } of calls) {
    assert.equal(headers.authorization, "ApiKey k1");
    assert.equal(headers["x-clientid"], "c1");
  }
}));

test("Edge: laufende Prüfung und falsche Zugangsdaten werden verständlich gemeldet", async () => {
  await withApi({ publish: { status: "Failed", errorCode: "InProgressSubmission" } },
    opts => assert.rejects(publishToEdge(opts), /noch in Prüfung/));
  await withApi({ unauthorized: true }, async (opts, calls) => {
    await assert.rejects(publishToEdge(opts), /HTTP 401.*Zugangsdaten/);
    assert.equal(calls.length, 1);
  });
});
