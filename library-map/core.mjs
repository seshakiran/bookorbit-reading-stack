export const MAX_CANDIDATES = 180;
export const MAX_VISIBLE = 12;
const broad = new Set([
  "general",
  "history",
  "science",
  "biography",
  "philosophy",
  "united states",
  "unknown",
  "other",
  "miscellaneous",
  "books",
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
export const bookId = (id) => {
  if (Number.isSafeInteger(Number(id)) && Number(id) > 0) return Number(id);
  return /^external:(audible:[A-Z0-9]{10}|goodreads:\d{1,12})$/.test(String(id))
    ? String(id)
    : null;
};
export function normalizeBook(raw) {
  const id = raw && bookId(raw.id);
  if (!id) return null;
  return {
    id,
    origin: typeof id === "number" ? "owned" : "external",
    saved: raw.saved === true,
    links: safeLinks(raw.links),
    aiConnections: (Array.isArray(raw.aiConnections) ? raw.aiConnections : [])
      .slice(0, 12)
      .filter(
        (r) =>
          r &&
          bookId(r.seed) &&
          ["closest", "unexpected"].includes(r.mode) &&
          typeof r.theme === "string" &&
          typeof r.reason === "string",
      )
      .map((r) => ({
        seed: bookId(r.seed),
        mode: r.mode,
        theme: text(r.theme, 70),
        reason: text(r.reason, 600),
        basis: [
          "catalog-description",
          "catalog-metadata",
          "model-knowledge",
        ].includes(r.basis)
          ? r.basis
          : "model-knowledge",
      })),
    recommendations: (Array.isArray(raw.recommendations)
      ? raw.recommendations
      : []
    )
      .slice(0, 4)
      .filter(
        (r) =>
          r && bookId(r.seed) && ["audible", "goodreads"].includes(r.source),
      )
      .map((r) => ({ seed: bookId(r.seed), source: r.source })),
    title: text(raw.title) || "Untitled",
    authors: names(raw.authors),
    genres: names(raw.genres),
    tags: names(raw.tags),
    series: text(raw.series ?? raw.seriesName),
    status:
      typeof id === "string"
        ? "external"
        : text(
            typeof raw.readStatus === "object"
              ? raw.readStatus?.status
              : (raw.readStatus ?? raw.status),
          ) || "unread",
    year: Number(raw.year ?? raw.publishedYear) || null,
  };
}
export function safeLinks(links) {
  return (Array.isArray(links) ? links : []).slice(0, 2).flatMap((link) => {
    if (!link || typeof link !== "object") return [];
    if (link.source === "audible" && /^[A-Z0-9]{10}$/.test(link.id))
      return [
        {
          source: "audible",
          id: link.id,
          url: `https://www.audible.com/pd/${link.id}`,
        },
      ];
    if (link.source === "goodreads" && /^\d{1,12}$/.test(link.id))
      return [
        {
          source: "goodreads",
          id: link.id,
          url: `https://www.goodreads.com/book/show/${link.id}`,
        },
      ];
    return [];
  });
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
  if (status === "external") return "external";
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
      if (other.has(key(label)) && !broad.has(key(label)))
        result.push({
          kind,
          label,
          key: `${kind}:${key(label)}`,
          weight,
          explanation: `Shared ${kind === "tag" ? "topic" : kind}: ${label}. Metadata match, not a claim of influence.`,
          provenance: "metadata",
        });
  }
  if (a.series && key(a.series) === key(b.series))
    result.push({
      kind: "series",
      label: a.series,
      key: `series:${key(a.series)}`,
      weight: 10,
      explanation: `Same series: ${a.series}.`,
      provenance: "metadata",
    });
  for (const recommendation of b.recommendations ?? []) {
    if (recommendation.seed === a.id)
      result.push({
        kind: "recommendation",
        label: `${recommendation.source === "audible" ? "Audible" : "Goodreads"} recommends`,
        key: `recommendation:${recommendation.source}`,
        weight: 1,
        provenance: "catalog",
        explanation: `${recommendation.source === "audible" ? "Audible" : "Goodreads"} lists this as related to ${a.title}. This does not establish a shared theme or influence.`,
      });
  }
  for (const relation of b.aiConnections ?? []) {
    if (relation.seed === a.id && relation.theme && relation.reason)
      result.push({
        kind: "ai",
        label: `AI: ${relation.theme}`,
        key: `ai:${key(relation.theme)}`,
        weight: 6,
        mode: relation.mode,
        provenance: "ai-interpretation",
        explanation: `AI interpretation: ${relation.reason}`,
        basis: relation.basis,
      });
  }
  return result;
}
export function buildMap(raws, focusId, options = {}) {
  const books = uniqueBooks(raws),
    focus = books.find((b) => b.id === bookId(focusId));
  if (!focus) throw new Error("This book is not available in this library.");
  const mode = options.mode === "unexpected" ? "unexpected" : "closest";
  const results = books
    .filter((b) => b.id !== focus.id)
    .map((book) => {
      const evidence = relationships(focus, book)
        .filter((e) => e.kind !== "ai" || e.mode === mode)
        .sort((a, b) => Number(b.kind === "ai") - Number(a.kind === "ai"));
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
          r.evidence.some((e) => e.kind === "ai" && e.mode === "unexpected") ||
          (focus.genres.length > 0 &&
            r.book.genres.length > 0 &&
            !focus.genres.some((g) =>
              r.book.genres.some((other) => key(other) === key(g)),
            ) &&
            !r.evidence.some((e) =>
              ["author", "series", "genre"].includes(e.kind),
            ) &&
            r.evidence.some((e) => e.kind === "tag" && e.weight > 0.35))),
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.book.title.localeCompare(b.book.title, "en") ||
        String(a.book.id).localeCompare(String(b.book.id)),
    );
  const counts = {
    all: results.length,
    unread: 0,
    reading: 0,
    read: 0,
    external: 0,
  };
  for (const r of results) counts[statusGroup(r.book.status)]++;
  const filtered = results.filter(
    (r) =>
      (!options.scope ||
        options.scope === "all" ||
        (options.scope === "owned"
          ? r.book.origin === "owned"
          : r.book.saved)) &&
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

export function goodreadsDestination(book) {
  const verified = safeLinks(book.links).find(
    (link) => link.source === "goodreads",
  );
  if (verified) return { url: verified.url, label: "View on Goodreads" };
  const query = [book.title, ...(book.authors ?? [])].join(" ").slice(0, 500);
  return {
    url: `https://www.goodreads.com/search?q=${encodeURIComponent(query)}`,
    label: "Find on Goodreads",
  };
}
