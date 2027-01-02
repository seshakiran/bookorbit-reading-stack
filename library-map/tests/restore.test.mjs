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
