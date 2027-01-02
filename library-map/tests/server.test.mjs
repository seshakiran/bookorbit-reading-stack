import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { once } from "node:events";
import { previewServer } from "../preview-server.mjs";

test("Preview serves whitelisted local assets and has no write or arbitrary-file routes", async (t) => {
  const server = previewServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(url);
  assert.equal(home.status, 200);
  assert.match(
    home.headers.get("content-security-policy"),
    /connect-src 'self'/,
  );
  assert.equal(home.headers.get("cache-control"), "no-store");
  assert.match(await home.text(), /Library Map/);
  assert.equal((await fetch(url + "/core.mjs")).status, 200);
  assert.equal((await fetch(url + "/native-adapter.mjs")).status, 404);
  assert.equal(
    (await fetch(url + "/..%2F..%2Fnative/config.json")).status,
    404,
  );
  assert.equal((await fetch(url + "/local-catalogue")).status, 404);
  assert.equal((await fetch(url, { method: "POST", body: "{}" })).status, 405);
  assert.equal(await (await fetch(url, { method: "HEAD" })).text(), "");
  const rejected = await new Promise((resolve, reject) => {
    const req = request(
      url,
      { headers: { Host: "untrusted.example" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end();
  });
  assert.equal(rejected, 403);
});
