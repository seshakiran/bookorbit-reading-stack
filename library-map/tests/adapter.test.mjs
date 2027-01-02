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

import { createDiscoverySource } from "../native-adapter.mjs";
import { buildMap } from "../core.mjs";
const candidate = {
  provider: "goodreads",
  providerId: "123",
  title: "Outside",
  authors: ["Other author"],
  genres: ["History"],
};
const stream = (events) =>
  new Response(
    events.map((item) => `data: ${JSON.stringify(item)}\n\n`).join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );

test("External search is opt-in and uses only configured sources, with no reading writes", async () => {
  const calls = [];
  const source = createDiscoverySource(async (path, init) => {
    calls.push([path, init]);
    if (path === "/api/v1/discover/status")
      return response({ enabled: true, sources: ["goodreads"] });
    if (path.startsWith("/api/v1/metadata-fetch/stream?")) {
      const query = new URLSearchParams(path.split("?")[1]);
      assert.equal(query.get("providers"), "goodreads");
      return stream([
        candidate,
        { ...candidate, provider: "audible", providerId: "B012345678" },
      ]);
    }
    return response({ items: [focus] });
  });
  assert.equal((await source.search("Outside")).length, 1);
  assert.equal(calls.length, 1);
  await source.enableDiscovery();
  const books = await source.search("Outside");
  assert.equal(books.length, 2);
  assert.equal(books[1].id, "external:goodreads:123");
  assert.ok(
    calls.every(
      ([path, init]) =>
        !init?.method ||
        (init.method === "POST" && path.endsWith("books/query")),
    ),
  );
  source.disableDiscovery();
  await assert.rejects(source.load(books[1].id), /Enable external/);
});

test("An external seed can recenter through the actual discovery contract and save only by explicit action", async () => {
  const calls = [];
  const source = createDiscoverySource(async (path, init) => {
    calls.push([path, init]);
    if (path === "/api/v1/discover/status")
      return response({ enabled: true, sources: ["goodreads"] });
    if (path.startsWith("/api/v1/metadata-fetch/lookup?"))
      return response(candidate);
    if (path.startsWith("/api/v1/discover/like/goodreads/123?"))
      return response({
        outcome: "ok",
        suggestions: [
          {
            title: "Related outside",
            authors: ["Someone"],
            links: [{ source: "goodreads", id: "456" }],
            workKey: "work:related",
          },
        ],
      });
    if (path.startsWith("/api/v1/discover/like/goodreads/456?"))
      return response({ outcome: "empty", suggestions: [] });
    if (path === "/api/v1/discover/saved") return response({});
    throw Error(`Unexpected path ${path}`);
  });
  await source.enableDiscovery();
  const data = await source.load("external:goodreads:123");
  const map = buildMap(data.books, data.focus.id);
  assert.equal(map.results.length, 1);
  assert.equal(map.results[0].evidence[0].kind, "recommendation");
  assert.equal(calls.filter(([, init]) => init?.method === "PUT").length, 0);
  const related = await source.load("external:goodreads:456");
  assert.ok(source.canSave(related.focus));
  await source.save(related.focus);
  const body = JSON.parse(calls.at(-1)[1].body);
  assert.deepEqual(Object.keys(body).sort(), ["saved", "work", "workKey"]);
  assert.equal(body.workKey, "work:related");
  assert.equal(
    body.work.links[0].url,
    "https://www.goodreads.com/book/show/456",
  );
});

test("Permission denial and disabled sources never start a catalog lookup", async () => {
  let calls = 0;
  const source = createDiscoverySource(async () => {
    calls++;
    return response({ enabled: false });
  });
  await assert.rejects(source.enableDiscovery(), /disabled/);
  assert.equal(calls, 1);
  const restricted = createDiscoverySource(
    async () => {
      throw Error("must not call");
    },
    { allowExternal: false },
  );
  assert.equal(restricted.enableDiscovery, undefined);
});

test("AI adapter sends only verified seed IDs, bounded owned candidate IDs and explicit consent", async () => {
  const calls = [];
  const source = createDiscoverySource(async (path, init) => {
    calls.push([path, init]);
    if (path === "/api/v1/library-map/status") return response({ ready: true });
    if (path === "/api/v1/library-map/analysis")
      return response({
        focus: { id: 1 },
        model: "Configured model",
        cached: false,
        rejectedCount: 1,
        connections: [
          {
            book: {
              id: "external:goodreads:123",
              title: "Outside",
              authors: ["Writer"],
              links: [{ source: "goodreads", id: "123" }],
            },
            mode: "unexpected",
            theme: "A contrasting perspective",
            reason:
              "A specific connection interpreted by the configured model.",
            basis: "model-knowledge",
            provenance: "ai-interpretation",
          },
        ],
      });
    throw Error("Unexpected request");
  });
  const data = await source.analyze(1, [
    2,
    2,
    ...Array.from({ length: 30 }, (_, i) => i + 3),
  ]);
  const body = JSON.parse(calls[1][1].body);
  assert.deepEqual(Object.keys(body).sort(), [
    "bookId",
    "candidateIds",
    "consent",
  ]);
  assert.equal(body.consent, true);
  assert.equal(body.candidateIds.length, 12);
  assert.equal(data.books[0].aiConnections[0].seed, 1);
  assert.equal(
    data.books[0].links[0].url,
    "https://www.goodreads.com/book/show/123",
  );
  assert.equal(data.rejectedCount, 1);
});

test("An absent or disabled AI server never starts a paid analysis", async () => {
  let calls = 0;
  const source = createDiscoverySource(async () => {
    calls++;
    return response({ ready: false, reason: "disabled" });
  });
  await assert.rejects(source.analyze(1, []), /Enable Library Map/);
  assert.equal(calls, 1);
});

test("A verified external seed remains usable for AI when the ordinary recommendation shelf fails", async () => {
  const source = createDiscoverySource(async (path) => {
    if (path === "/api/v1/discover/status")
      return response({ enabled: true, sources: ["goodreads"] });
    if (path.startsWith("/api/v1/metadata-fetch/lookup?"))
      return response(candidate);
    return { ok: false, status: 403 };
  });
  await source.enableDiscovery();
  const data = await source.load("external:goodreads:123");
  assert.equal(data.focus.id, "external:goodreads:123");
  assert.equal(data.books.length, 1);
  assert.match(data.notice, /still request AI/);
});
