export const MAX_CANDIDATES = 180;
export const MAX_VISIBLE = 12;
const broad = new Set([
  "fiction",
  "nonfiction",
  "non-fiction",
  "literature",
  "science fiction",
  "fantasy",
]);
export const key = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("en");
const text = (value, n = 180) =>
  String(value ?? "")
    .trim()
    .slice(0, n);
const names = (values) => [
  ...new Map(
    (Array.isArray(values) ? values : [])
      .slice(0, 40)
      .map((v) => text(typeof v === "object" ? v?.name : v))
      .filter(Boolean)
      .map((v) => [key(v), v]),
  ).values(),
];
export function normalizeBook(raw) {
  if (!raw || !Number.isSafeInteger(Number(raw.id)) || Number(raw.id) < 1)
    return null;
  return {
    id: Number(raw.id),
    title: text(raw.title) || "Untitled",
    authors: names(raw.authors),
    genres: names(raw.genres),
    tags: names(raw.tags),
    series: text(raw.series ?? raw.seriesName),
    status:
      text(
        typeof raw.readStatus === "object"
          ? raw.readStatus?.status
          : (raw.readStatus ?? raw.status),
      ) || "unread",
    year: Number(raw.year ?? raw.publishedYear) || null,
  };
}
export function uniqueBooks(raws) {
  const seen = new Map();
  for (const raw of raws.slice(0, MAX_CANDIDATES + 1)) {
    const b = normalizeBook(raw);
    if (b && !seen.has(b.id)) seen.set(b.id, b);
  }
  return [...seen.values()];
}
export function statusGroup(status) {
  if (["reading", "rereading", "on_hold"].includes(status)) return "reading";
  if (["read", "finished", "skimmed"].includes(status)) return "read";
  return "unread";
}
export function relationships(a, b) {
  const result = [];
  for (const [kind, field, weight] of [
    ["author", "authors", 8],
    ["tag", "tags", 5],
    ["genre", "genres", 2],
  ]) {
    const other = new Set(b[field].map(key));
    for (const label of a[field])
      if (other.has(key(label)))
        result.push({
          kind,
          label,
          key: `${kind}:${key(label)}`,
          weight: broad.has(key(label)) ? 0.35 : weight,
        });
  }
  if (a.series && key(a.series) === key(b.series))
    result.push({
      kind: "series",
      label: a.series,
      key: `series:${key(a.series)}`,
      weight: 10,
    });
  return result;
}
export function buildMap(raws, focusId, options = {}) {
  const books = uniqueBooks(raws),
    focus = books.find((b) => b.id === Number(focusId));
  if (!focus) throw new Error("This book is not available in this library.");
  const mode = options.mode === "unexpected" ? "unexpected" : "closest";
  const results = books
    .filter((b) => b.id !== focus.id)
    .map((book) => {
      const evidence = relationships(focus, book);
      return {
        book,
        evidence,
        score: evidence.reduce((n, e) => n + e.weight, 0),
      };
    })
    .filter(
      (r) =>
        r.evidence.length &&
        (mode !== "unexpected" ||
          (!r.evidence.some((e) =>
            ["author", "series", "genre"].includes(e.kind),
          ) &&
            r.evidence.some((e) => e.kind === "tag" && e.weight > 0.35))),
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.book.title.localeCompare(b.book.title, "en") ||
        a.book.id - b.book.id,
    );
  const counts = { all: results.length, unread: 0, reading: 0, read: 0 };
  for (const r of results) counts[statusGroup(r.book.status)]++;
  const filtered = results.filter(
    (r) =>
      (!options.status ||
        options.status === "all" ||
        statusGroup(r.book.status) === options.status) &&
      (!options.hub || r.evidence.some((e) => e.key === options.hub)),
  );
  const limit = Math.max(
    1,
    Math.min(MAX_VISIBLE, Number(options.limit) || MAX_VISIBLE),
  );
  const visible = filtered.slice(0, limit);
  const hubs = new Map();
  for (const r of visible)
    for (const e of r.evidence) {
      const hub = hubs.get(e.key) ?? { ...e, count: 0 };
      hub.count++;
      hubs.set(e.key, hub);
    }
  return {
    focus,
    mode,
    results: visible,
    total: filtered.length,
    counts,
    hubs: [...hubs.values()]
      .sort(
        (a, b) =>
          b.count * b.weight - a.count * a.weight || a.key.localeCompare(b.key),
      )
      .slice(0, 6),
  };
}
export function layoutGraph(map) {
  const slots = [-145, 180, 145, -35, 0, 35],
    hubs = map.hubs.map((h, i) => {
      const a = (slots[i] * Math.PI) / 180;
      return {
        ...h,
        angle: slots[i],
        x: 600 + Math.cos(a) * 238,
        y: 350 + Math.sin(a) * 158,
        books: [],
      };
    });
  for (const r of map.results) {
    const choices = hubs
      .filter((h) => r.evidence.some((e) => e.key === h.key))
      .sort((a, b) => a.books.length - b.books.length || b.weight - a.weight);
    if (choices[0]) choices[0].books.push(r);
  }
  const nodes = [];
  // Stable rows on either side keep long labels from colliding around the poles.
  for (const side of [-1, 1]) {
    const entries = hubs
      .filter((h) => (h.x < 600 ? -1 : 1) === side)
      .flatMap((h) => h.books.map((r) => ({ ...r, hub: h.key })));
    for (let i = 0; i < entries.length; i++) {
      nodes.push({
        ...entries[i],
        x: side < 0 ? 115 : 1085,
        y: 65 + ((i + 0.5) * 550) / entries.length,
        side,
      });
    }
  }
  return { hubs: hubs.filter((h) => h.books.length), nodes };
}
export function searchBooks(books, query, limit = 12) {
  const q = key(query);
  return uniqueBooks(books)
    .filter(
      (b) =>
        !q ||
        key(
          [b.title, ...b.authors, ...b.tags, ...b.genres, b.series].join(" "),
        ).includes(q),
    )
    .slice(0, Math.min(limit, 20));
}
