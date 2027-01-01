import test from "node:test";
import assert from "node:assert/strict";
import { createBookOrbitSource } from "../native-adapter.mjs";
const response = (data) => ({ ok: true, status: 200, json: async () => data });
const focus = {
  id: 1,
  title: "A",
  authors: [{ id: 8, name: "Author" }],
  genres: ["Genre"],
  tags: ["Topic"],
  seriesName: "Series",
  readingProgress: 0.27,
  annotations: ["private"],
};

test("Native adapter uses reviewed read routes, zero-based pages, dir sort and bounded permission-filtered candidates", async () => {
  const requests = [];
  const controller = new AbortController();
  const source = createBookOrbitSource(async (path, init) => {
    requests.push({ path, init });
    if (path.includes("deferReadAloudSync")) return response(focus);
    const body = JSON.parse(init.body);
    assert.equal(body.pagination.page, 0);
    assert.deepEqual(body.sort, [{ field: "title", dir: "asc" }]);
    assert.equal(body.collapseLinked, false);
    assert.ok(body.pagination.size <= 40);
    if (body.filter) {
      assert.deepEqual(Object.keys(body.filter).sort(), [
        "join",
        "rules",
        "type",
      ]);
      const rule = body.filter.rules[0];
      assert.equal(rule.operator, "includesAny");
      assert.ok(["author", "series", "genre", "tag"].includes(rule.field));
      assert.ok(rule.value.length <= 12);
    }
    return response({
      total: 10000,
      items: Array.from({ length: 40 }, (_, i) => ({
        ...focus,
        id: requests.length * 100 + i,
      })),
    });
  });
  const data = await source.load(1, controller.signal);
  assert.equal(requests.length, 5);
  assert.equal(requests[0].path, "/api/v1/books/1?deferReadAloudSync=true");
  assert.ok(requests.every((r) => r.init.signal === controller.signal));
  assert.ok(
    requests
      .slice(1)
      .every(
        (r) => r.path === "/api/v1/books/query" && r.init.method === "POST",
      ),
  );
  assert.equal(data.books.length, 161);
  assert.equal(data.limited, true);
  assert.ok(
    data.books.every((b) => !("readingProgress" in b) && !("annotations" in b)),
  );
});

test("Search is bounded and private runtime fields are discarded", async () => {
  let request;
  const source = createBookOrbitSource(async (path, init) => {
    request = { path, body: JSON.parse(init.body) };
    return response({ items: [focus] });
  });
  const found = await source.search("x".repeat(300));
  assert.equal(request.body.q.length, 200);
  assert.equal(request.body.pagination.size, 12);
  assert.ok(!request.body.filter);
  assert.deepEqual(found[0].authors, ["Author"]);
  assert.ok(!("readingProgress" in found[0]));
});

test("Unauthorized seed fails closed without candidate queries or private server error text", async () => {
  let calls = 0;
  const source = createBookOrbitSource(async () => {
    calls++;
    return {
      ok: false,
      status: 403,
      json: async () => {
        throw Error("private");
      },
    };
  });
  await assert.rejects(source.load(1), /Sign in to BookOrbit/);
  assert.equal(calls, 1);
  await assert.rejects(source.load("../progress"), /Choose a book/);
  assert.equal(calls, 1);
});

test("Books without metadata make no candidate queries and aborts propagate", async () => {
  let calls = 0;
  const source = createBookOrbitSource(async () => {
    calls++;
    return response({ id: 1, title: "No metadata" });
  });
  assert.equal((await source.load(1)).books.length, 1);
  assert.equal(calls, 1);
  const aborted = createBookOrbitSource(async () => {
    throw new DOMException("aborted", "AbortError");
  });
  await assert.rejects(aborted.load(1), { name: "AbortError" });
});
