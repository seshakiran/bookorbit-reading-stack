import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMap,
  layoutGraph,
  normalizeBook,
  relationships,
  searchBooks,
  MAX_CANDIDATES,
  MAX_VISIBLE,
} from "../core.mjs";
import { demoBooks } from "../demo-catalog.mjs";

const book = (id, fields = {}) => ({
  id,
  title: `Book ${id}`,
  authors: [],
  genres: [],
  tags: [],
  ...fields,
});

test("Closest ranks exact series and author evidence above a broad genre", () => {
  const rows = [
    book(1, {
      authors: ["A"],
      genres: ["Fiction"],
      series: "S",
      tags: ["Memory"],
    }),
    book(2, { authors: ["A"], series: "S" }),
    book(3, { genres: ["Fiction"] }),
    book(4, { tags: ["Memory"] }),
  ];
  const map = buildMap(rows, 1);
  assert.deepEqual(
    map.results.map((r) => r.book.id),
    [2, 4],
  );
  assert.deepEqual(
    map.results[0].evidence.map((e) => e.kind),
    ["author", "series"],
  );
  assert.ok(!map.results.some((r) => r.book.id === 3));
  assert.deepEqual(buildMap(rows.slice().reverse(), 1), map);
});

test("Unexpected requires a specific shared topic and excludes the same author, series or genre", () => {
  const rows = [
    book(1, {
      authors: ["A"],
      genres: ["G"],
      series: "S",
      tags: ["Memory", "Fiction"],
    }),
    book(2, { tags: ["Memory"], genres: ["Other"] }),
    book(3, { tags: ["Memory"], authors: ["A"] }),
    book(4, { tags: ["Memory"], genres: ["G"] }),
    book(5, { tags: ["Memory"], series: "S" }),
    book(6, { tags: ["Fiction"] }),
    book(7),
  ];
  const map = buildMap(rows, 1, { mode: "unexpected" });
  assert.deepEqual(
    map.results.map((r) => r.book.id),
    [2],
  );
  assert.equal(map.results[0].evidence[0].label, "Memory");
});

test("Normalization never retains or mutates progress, annotations, paths or pairing; editions keep IDs", () => {
  const input = book(1, {
    title: "Same title",
    authors: [{ id: 7, name: "Author" }],
    readStatus: { status: "reading" },
    readingProgress: 0.27,
    annotations: [{ text: "private" }],
    path: "/private/book.epub",
    pairing: "private",
  });
  const before = JSON.stringify(input);
  const normal = normalizeBook(input);
  assert.deepEqual(
    Object.keys(normal).sort(),
    [
      "id",
      "origin",
      "links",
      "recommendations",
      "aiConnections",
      "saved",
      "title",
      "authors",
      "genres",
      "tags",
      "series",
      "status",
      "year",
    ].sort(),
  );
  assert.equal(normal.status, "reading");
  const rows = [input, { ...input, id: 2 }];
  assert.equal(buildMap(rows, 1).results[0].book.id, 2);
  assert.equal(JSON.stringify(input), before);
  assert.equal(normalizeBook({ id: "../bad" }), null);
});

test("Empty metadata produces honest empty views and unavailable books fail closed", () => {
  assert.equal(buildMap([book(1), book(2)], 1).total, 0);
  assert.deepEqual(layoutGraph(buildMap([book(1)], 1)), {
    hubs: [],
    nodes: [],
  });
  assert.throws(() => buildMap([book(1)], 2), /not available/);
});

test("Bounded layout has real edges, finite coordinates, stable rows and working filters", () => {
  const rows = Array.from({ length: 1000 }, (_, i) =>
    book(i + 1, { tags: ["Memory"], status: i % 2 ? "read" : "unread" }),
  );
  const map = buildMap(rows, 1);
  assert.equal(map.total, MAX_CANDIDATES);
  assert.equal(map.results.length, MAX_VISIBLE);
  const graph = layoutGraph(map);
  assert.equal(graph.nodes.length, MAX_VISIBLE);
  assert.ok(
    graph.nodes.every(
      (n) =>
        Number.isFinite(n.x) &&
        Number.isFinite(n.y) &&
        n.evidence.some((e) => e.key === n.hub),
    ),
  );
  assert.equal(
    new Set(graph.nodes.map((n) => `${n.x}:${n.y}`)).size,
    graph.nodes.length,
  );
  assert.ok(
    buildMap(rows, 1, { status: "read", hub: "tag:memory" }).results.every(
      (r) => r.book.status === "read",
    ),
  );
  assert.equal(buildMap(rows, 1, { hub: "tag:missing" }).total, 0);
  assert.equal(searchBooks(rows, "Memory").length, 12);
});

test("Demo supports explained Closest and cross-genre Unexpected views", () => {
  const closest = buildMap(demoBooks, 1),
    unexpected = buildMap(demoBooks, 1, { mode: "unexpected" });
  assert.ok(closest.total > unexpected.total && unexpected.total > 0);
  for (const row of unexpected.results)
    assert.ok(
      !relationships(unexpected.focus, row.book).some((e) =>
        ["author", "series", "genre"].includes(e.kind),
      ),
    );
});

test("Generic labels cannot make unrelated books point to 1776", () => {
  const rows = [
    book(1, { title: "1776", genres: ["General", "History"] }),
    book(2, { title: "Unrelated science fiction", genres: ["General"] }),
  ];
  assert.equal(buildMap(rows, 1).total, 0);
});

test("Catalog recommendations are directional, source labeled and never invented Unexpected links", () => {
  const rows = [
    book(1),
    {
      id: "external:goodreads:123",
      title: "Outside",
      recommendations: [{ seed: 1, source: "goodreads" }],
      links: [{ source: "goodreads", id: "123", url: "javascript:bad" }],
    },
  ];
  const map = buildMap(rows, 1);
  assert.equal(map.results[0].book.origin, "external");
  assert.equal(map.results[0].evidence[0].provenance, "catalog");
  assert.match(map.results[0].evidence[0].explanation, /does not establish/);
  assert.equal(
    map.results[0].book.links[0].url,
    "https://www.goodreads.com/book/show/123",
  );
  assert.equal(buildMap(rows, 1, { mode: "unexpected" }).total, 0);
  assert.equal(buildMap(rows, 1, { scope: "owned" }).total, 0);
  assert.equal(buildMap(rows, "external:goodreads:123").total, 0);
  assert.equal(normalizeBook({ id: "external:goodreads:../bad" }), null);
});

test("AI edges are directional, mode-specific interpretations and do not change metadata or reading status", () => {
  const focus = {
    id: 1,
    title: "Seed",
    authors: ["Writer"],
    genres: ["Fiction"],
    tags: [],
    status: "reading",
  };
  const outside = {
    id: "external:goodreads:123",
    title: "Outside",
    authors: ["Other"],
    genres: [],
    aiConnections: [
      {
        seed: 1,
        mode: "unexpected",
        theme: "A contrasting idea",
        reason: "A specific contrasting perspective to explore.",
        basis: "model-knowledge",
      },
    ],
  };
  const before = JSON.stringify([focus, outside]);
  const map = buildMap([focus, outside], 1, { mode: "unexpected" });
  assert.equal(map.results[0].evidence[0].provenance, "ai-interpretation");
  assert.match(map.results[0].evidence[0].explanation, /^AI interpretation:/);
  assert.equal(map.focus.status, "reading");
  assert.equal(buildMap([focus, outside], 1, { mode: "closest" }).total, 0);
  assert.equal(
    buildMap([focus, outside], outside.id, { mode: "unexpected" }).total,
    0,
  );
  assert.equal(JSON.stringify([focus, outside]), before);
});
