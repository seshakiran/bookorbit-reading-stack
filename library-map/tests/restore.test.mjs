import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBook, goodreadsDestination } from "../core.mjs";
import { mountLibraryMap } from "../widget.mjs";
import { createDiscoverySource } from "../native-adapter.mjs";

const focus = { id: 1, title: "Seed", authors: ["Writer"] };
const outside = {
  id: "external:goodreads:123",
  title: "Outside",
  authors: ["Author"],
  links: [{ source: "goodreads", id: "123" }],
};
const saved = {
  savedAt: "2027-01-01T00:00:00Z",
  analysis: {
    focus,
    connections: [
      {
        book: outside,
        mode: "closest",
        theme: "Specific connection",
        reason: "A useful comparison across different perspectives.",
        provenance: "ai-interpretation",
        basis: "model-knowledge",
      },
    ],
    model: "local-model",
  },
};
const ok = (value) => ({ ok: true, status: 200, json: async () => value });
test("restoring uses saved metadata and internal read routes only, preserving current owned display status", async () => {
  const requests = [];
  const source = createDiscoverySource(async (path, init = {}) => {
    requests.push([path, init.method]);
    if (path.endsWith("/latest")) return ok(saved);
    if (path === "/api/v1/discover/status")
      return ok({ enabled: true, sources: ["goodreads"] });
    if (path.startsWith("/api/v1/books/1?"))
      return ok({ ...focus, status: "reading" });
    if (path === "/api/v1/books/query") return ok({ items: [] });
    throw new Error("Unexpected request " + path);
  });
  const dataset = await source.latest();
  assert.equal(dataset.focus.status, "reading");
  assert.equal(dataset.aiModel, "local-model");
  assert.equal(
    dataset.books.find((book) => book.id === outside.id).links[0].url,
    "https://www.goodreads.com/book/show/123",
  );
  assert.ok(
    requests.every(
      ([path, method]) => method !== "POST" || path === "/api/v1/books/query",
    ),
  );
  assert.ok(
    !requests.some(
      ([path]) =>
        path.includes("/analysis") ||
        path.includes("metadata") ||
        path.includes("/discover/books"),
    ),
  );
});
test("opening the map automatically renders saved connections and prominent Goodreads links without inference", async () => {
  let calls = 0;
  const root = {
    innerHTML: "",
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
    replaceChildren() {},
  };
  const seed = normalizeBook(focus),
    target = normalizeBook({
      ...outside,
      aiConnections: [
        {
          seed: 1,
          mode: "closest",
          theme: "Specific connection",
          reason: "A useful comparison across different perspectives.",
          basis: "model-knowledge",
        },
      ],
    });
  const controller = mountLibraryMap(
    { attachShadow: () => root },
    {
      source: {
        latest: async () => ({
          focus: seed,
          books: [seed, target],
          aiModel: "local-model",
          restored: true,
        }),
        analyze: async () => {
          calls++;
        },
        load: async () => {
          throw Error("Should restore");
        },
      },
    },
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(root.innerHTML, /Your saved AI analysis/);
  assert.match(root.innerHTML, /Outside/);
  assert.match(root.innerHTML, /View on Goodreads/);
  assert.match(root.innerHTML, /https:\/\/www.goodreads.com\/book\/show\/123/);
  assert.equal(calls, 0);
  controller.dispose();
});
test("Goodreads destinations use verified IDs or an explicitly labeled title/author search", () => {
  assert.deepEqual(goodreadsDestination(outside), {
    label: "View on Goodreads",
    url: "https://www.goodreads.com/book/show/123",
  });
  const link = goodreadsDestination({
    ...focus,
    title: "<Seed & title>",
    links: [
      { source: "goodreads", id: "../unsafe", url: "javascript:alert(1)" },
    ],
  });
  assert.equal(link.label, "Find on Goodreads");
  assert.equal(new URL(link.url).hostname, "www.goodreads.com");
  assert.equal(
    new URL(link.url).searchParams.get("q"),
    "<Seed & title> Writer",
  );
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
function interactiveRoot() {
  const handlers = new Map();
  const root = {
    innerHTML: "",
    querySelector: () => null,
    addEventListener(type, handler) {
      handlers.set(type, handler);
    },
    removeEventListener(type) {
      handlers.delete(type);
    },
    replaceChildren() {},
  };
  const click = (dataset) =>
    handlers.get("click")({ target: { closest: () => ({ dataset }) } });
  return { root, click };
}
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
function connected(seed, title = "New connection") {
  return normalizeBook({
    id: "external:goodreads:789",
    title,
    authors: ["Another writer"],
    links: [{ source: "goodreads", id: "789" }],
    aiConnections: [
      {
        seed,
        mode: "closest",
        theme: "Different perspectives",
        reason: "A specific connection for this new starting point.",
        basis: "model-knowledge",
      },
    ],
  });
}

test("clicking an external suggestion centers it before AI finishes, then reuses results on return", async () => {
  const { root, click } = interactiveRoot(),
    pending = deferred(),
    calls = [];
  const seed = normalizeBook(focus),
    target = normalizeBook(outside);
  const controller = mountLibraryMap(
    { attachShadow: () => root },
    {
      source: {
        latest: async () => ({
          focus: seed,
          books: [seed, target],
          aiModel: "saved-model",
        }),
        load: async (id, signal, options) => {
          assert.equal(id, target.id);
          assert.equal(options.recommendations, false);
          return { focus: target, books: [target] };
        },
        analyze: (id, candidates, signal) => {
          calls.push({ id, candidates, signal });
          return pending.promise;
        },
      },
    },
  );
  await tick();
  assert.equal(calls.length, 0);
  click({ book: target.id });
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, target.id);
  assert.match(root.innerHTML, /EXTERNAL CATALOG/);
  assert.match(root.innerHTML, /Finding and verifying this book/);
  // Repeated clicks cannot cancel and restart the same in-flight request.
  click({ book: target.id });
  await tick();
  assert.equal(calls.length, 1);
  pending.resolve({ books: [connected(target.id)], model: "live-model" });
  await tick();
  assert.match(root.innerHTML, /New connection/);
  click({ action: "back" });
  await tick();
  assert.match(root.innerHTML, /Seed/);
  assert.equal(calls.length, 1);
  click({ book: target.id });
  await tick();
  assert.match(root.innerHTML, /Reusing this visit/);
  assert.equal(calls.length, 1);
  controller.dispose();
});

test("moving to a second book cancels stale analysis without replacing the new center or busy state", async () => {
  const { root, click } = interactiveRoot(),
    first = deferred(),
    second = deferred(),
    calls = [];
  const seed = normalizeBook(focus),
    a = normalizeBook(outside),
    b = normalizeBook({
      ...outside,
      id: "external:goodreads:456",
      title: "Second seed",
      links: [{ source: "goodreads", id: "456" }],
    });
  const controller = mountLibraryMap(
    { attachShadow: () => root },
    {
      source: {
        latest: async () => ({
          focus: seed,
          books: [seed, a, b],
          aiModel: "saved-model",
        }),
        load: async (id) => ({ focus: id === a.id ? a : b, books: [a, b] }),
        analyze: (id, ids, signal) => {
          calls.push({ id, signal });
          return id === a.id ? first.promise : second.promise;
        },
      },
    },
  );
  await tick();
  click({ book: a.id });
  await tick();
  click({ book: b.id });
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].signal.aborted, true);
  first.resolve({
    books: [connected(a.id, "Stale result")],
    model: "old-model",
  });
  await tick();
  assert.doesNotMatch(root.innerHTML, /Stale result/);
  assert.match(root.innerHTML, /Analyzing and verifying/);
  second.resolve({
    books: [connected(b.id, "Fresh result")],
    model: "new-model",
  });
  await tick();
  assert.match(root.innerHTML, /Fresh result/);
  assert.doesNotMatch(root.innerHTML, /Stale result/);
  controller.dispose();
});

test("failed automatic analysis keeps the selected book and permits an explicit retry", async () => {
  const { root, click } = interactiveRoot();
  let calls = 0;
  const seed = normalizeBook(focus),
    target = normalizeBook(outside);
  const controller = mountLibraryMap(
    { attachShadow: () => root },
    {
      source: {
        latest: async () => ({
          focus: seed,
          books: [seed, target],
          aiModel: "saved-model",
        }),
        load: async () => ({ focus: target, books: [target] }),
        analyze: async () => {
          calls++;
          if (calls === 1) throw Error("Allowance reached; retry later.");
          return { books: [connected(target.id)], model: "retry-model" };
        },
      },
    },
  );
  await tick();
  click({ book: target.id });
  await tick();
  assert.match(root.innerHTML, /Outside/);
  assert.match(root.innerHTML, /Allowance reached/);
  assert.equal(calls, 1);
  click({ action: "analyze" });
  await tick();
  assert.match(root.innerHTML, /New connection/);
  assert.equal(calls, 2);
  controller.dispose();
});

test("external recentering skips catalog recommendation requests and analyzes by verified provider ID", async () => {
  const requests = [];
  const source = createDiscoverySource(async (path, init = {}) => {
    requests.push([path, init]);
    if (path.endsWith("/latest")) return ok(saved);
    if (path === "/api/v1/discover/status")
      return ok({ enabled: true, sources: ["goodreads"] });
    if (path.startsWith("/api/v1/books/1?")) return ok(focus);
    if (path === "/api/v1/books/query") return ok({ items: [] });
    if (path === "/api/v1/library-map/status") return ok({ ready: true });
    if (path === "/api/v1/library-map/analysis")
      return ok({ focus: outside, connections: [], model: "live-model" });
    throw Error("Unexpected request " + path);
  });
  await source.latest();
  requests.length = 0;
  const data = await source.load(outside.id, undefined, {
    recommendations: false,
  });
  assert.equal(data.focus.id, outside.id);
  assert.equal(requests.length, 0);
  await source.analyze(outside.id);
  const [, init] = requests.find(([path]) => path.endsWith("/analysis"));
  assert.deepEqual(JSON.parse(init.body), {
    source: "goodreads",
    providerId: "123",
    candidateIds: [],
    consent: true,
  });
  assert.equal(requests.length, 2);
});
