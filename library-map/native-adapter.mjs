import {
  normalizeBook,
  uniqueBooks,
  MAX_CANDIDATES,
  safeLinks,
  bookId,
} from "./core.mjs";
const query = (filter, size = 40, q) => ({
  filter,
  q,
  sort: [{ field: "title", dir: "asc" }],
  pagination: { page: 0, size },
  collapseLinked: false,
});
export function createBookOrbitSource(request) {
  async function read(path, init = {}) {
    // The sole POST is BookOrbit's permission-filtered, SELECT-only catalog query.
    if (
      !(path === "/api/v1/books/query" && init.method === "POST") &&
      !(
        /^\/api\/v1\/books\/\d+\?deferReadAloudSync=true$/.test(path) &&
        !init.method
      )
    )
      throw new Error("Unsupported Library Map request.");
    const response = await request(path, init);
    if (!response.ok)
      throw new Error(
        response.status === 401 || response.status === 403
          ? "Sign in to BookOrbit with access to this library."
          : "Could not load this part of your library. Please retry.",
      );
    return response.json();
  }
  const catalogue = (body, signal) =>
    read("/api/v1/books/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  return {
    label: "Your BookOrbit library",
    async search(q, signal) {
      return uniqueBooks(
        (await catalogue(query(undefined, 12, String(q).slice(0, 200)), signal))
          .items ?? [],
      );
    },
    async load(id, signal) {
      if (!Number.isSafeInteger(Number(id)) || Number(id) < 1)
        throw new Error("Choose a book from your library.");
      const focus = normalizeBook(
        await read(`/api/v1/books/${Number(id)}?deferReadAloudSync=true`, {
          signal,
        }),
      );
      if (!focus) throw new Error("This book is unavailable.");
      const fields = [
        ["author", focus.authors],
        ["series", focus.series ? [focus.series] : []],
        ["tag", focus.tags],
        ["genre", focus.genres],
      ];
      const pages = await Promise.all(
        fields
          .filter(([, values]) => values.length)
          .map(([field, values]) =>
            catalogue(
              query({
                type: "group",
                join: "OR",
                rules: [
                  {
                    type: "rule",
                    field,
                    operator: "includesAny",
                    value: values.slice(0, 12),
                  },
                ],
              }),
              signal,
            ),
          ),
      );
      return {
        focus,
        books: uniqueBooks([
          focus,
          ...pages.flatMap((p) => p.items ?? []),
        ]).slice(0, MAX_CANDIDATES),
        limited: pages.some((p) => p.total > 40),
        label: "Your BookOrbit library",
      };
    },
  };
}

// External lookups use the server's existing provider configuration and permissions.
// They are enabled by an explicit reader action, never by opening this route.
export function createDiscoverySource(request, { allowExternal = true } = {}) {
  if (!allowExternal) return createBookOrbitSource(request);
  const library = createBookOrbitSource(request);
  const external = new Map();
  let sources = [];
  let enabled = false;
  const remember = (book) => {
    if (!book) return null;
    external.set(book.id, book);
    if (external.size > MAX_CANDIDATES)
      external.delete(external.keys().next().value);
    return book;
  };
  async function get(path, signal) {
    const response = await request(path, {
      signal: AbortSignal.any([
        signal ?? new AbortController().signal,
        AbortSignal.timeout(20000),
      ]),
    });
    if (!response.ok)
      throw new Error(
        response.status === 403
          ? "External discovery is unavailable for your account."
          : "External discovery is unavailable. Your library is still accessible.",
      );
    return response.json();
  }
  function candidate(raw) {
    if (!raw) return null;
    const link = safeLinks([{ source: raw.provider, id: raw.providerId }])[0];
    if (!link || !sources.includes(link.source) || !raw.title) return null;
    return remember(
      normalizeBook({
        ...raw,
        id: `external:${link.source}:${link.id}`,
        links: [link],
        status: "external",
      }),
    );
  }
  async function catalogSearch(q, signal) {
    if (!q.trim() || !sources.length) return [];
    const params = new URLSearchParams({
      title: q.trim().slice(0, 200),
      providers: sources.join(","),
    });
    const combined = AbortSignal.any([
      signal ?? new AbortController().signal,
      AbortSignal.timeout(20000),
    ]);
    const response = await request(`/api/v1/metadata-fetch/stream?${params}`, {
      signal: combined,
    });
    if (!response.ok || !response.body)
      throw new Error(
        "Catalog search is unavailable. Try your library or retry later.",
      );
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "",
      bytes = 0;
    const found = [];
    try {
      while (found.length < 20) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1_000_000)
          throw new Error("Catalog response exceeded the preview limit.");
        buffer += decoder
          .decode(value, { stream: true })
          .replace(/\r\n/g, "\n");
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) !== -1) {
          const event = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (/^event:\s*provider-status/m.test(event)) continue;
          const data = event
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart())
            .join("\n");
          if (!data) continue;
          let raw;
          try {
            raw = JSON.parse(data);
          } catch {
            continue;
          }
          const book = candidate(raw);
          if (book && !found.some((b) => b.id === book.id) && found.length < 20)
            found.push(book);
        }
      }
    } finally {
      await reader.cancel();
    }
    return found;
  }
  async function suggestions(focus, signal) {
    let path;
    if (typeof focus.id === "number")
      path = `/api/v1/discover/books/${focus.id}`;
    else {
      const link = focus.links.find((link) => sources.includes(link.source));
      if (!link) return [];
      const query = new URLSearchParams({ title: focus.title.slice(0, 500) });
      if (focus.authors[0]) query.set("author", focus.authors[0].slice(0, 255));
      path = `/api/v1/discover/like/${link.source}/${link.id}?${query}`;
    }
    const response = await get(path, signal);
    if (response.outcome === "unavailable")
      throw new Error(
        "The catalog provider could not return recommendations. Retry later.",
      );
    return (response.suggestions ?? []).slice(0, 24).flatMap((raw) => {
      const links = safeLinks(raw.links).filter((link) =>
        sources.includes(link.source),
      );
      if (!links.length) return [];
      const first = links[0];
      const book = normalizeBook({
        ...raw,
        id: `external:${first.source}:${first.id}`,
        links,
        status: "external",
        recommendations: links.map((link) => ({
          seed: focus.id,
          source: link.source,
        })),
      });
      if (book && typeof raw.workKey === "string")
        book.workKey = raw.workKey.slice(0, 4096);
      return book ? [remember(book)] : [];
    });
  }
  return {
    label: "BookOrbit library and external catalogs",
    async enableDiscovery(signal) {
      const status = await get("/api/v1/discover/status", signal);
      sources = status.enabled
        ? (status.sources ?? []).filter((source) =>
            ["audible", "goodreads"].includes(source),
          )
        : [];
      if (!sources.length)
        throw new Error(
          "External discovery is disabled or has no available sources. Ask your BookOrbit administrator to check Discover settings.",
        );
      enabled = true;
    },
    disableDiscovery() {
      enabled = false;
      external.clear();
    },
    async search(q, signal) {
      const owned = await library.search(q, signal);
      if (!enabled || !q.trim()) return owned;
      return [...owned, ...(await catalogSearch(q, signal))];
    },
    async load(id, signal) {
      if (typeof bookId(id) === "number") {
        const local = await library.load(id, signal);
        if (!enabled) return local;
        try {
          return {
            ...local,
            books: uniqueBooks([
              ...local.books,
              ...(await suggestions(local.focus, signal)),
            ]),
            label: this.label,
          };
        } catch (error) {
          if (signal?.aborted) throw error;
          return { ...local, notice: error.message };
        }
      }
      if (!enabled || !bookId(id))
        throw new Error(
          "Enable external discovery and choose a catalog search result.",
        );
      let focus = external.get(id);
      if (!focus) {
        const [, source, providerId] = id.split(":");
        if (!sources.includes(source))
          throw new Error("This catalog source is disabled.");
        focus = candidate(
          await get(
            `/api/v1/metadata-fetch/lookup?${new URLSearchParams({ provider: source, id: providerId })}`,
            signal,
          ),
        );
      }
      if (!focus)
        throw new Error(
          "The catalog could not verify this book. Search by title again.",
        );
      return {
        focus,
        books: [focus, ...(await suggestions(focus, signal))],
        label: this.label,
      };
    },
    canSave(book) {
      return enabled && !!external.get(book.id)?.workKey;
    },
    async save(book, signal) {
      if (
        !enabled ||
        typeof book.id === "number" ||
        !book.links.length ||
        !external.get(book.id)?.workKey
      )
        throw new Error("Choose an external catalog book first.");
      const response = await request("/api/v1/discover/saved", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          workKey: book.workKey ?? external.get(book.id)?.workKey,
          saved: true,
          work: {
            workKey: book.workKey ?? external.get(book.id)?.workKey,
            title: book.title,
            authors: book.authors,
            coverUrl: null,
            coverShape: "portrait",
            links: book.links,
            ...(book.series ? { seriesName: book.series } : {}),
          },
        }),
      });
      if (!response.ok)
        throw new Error(
          "Could not save this recommendation. Please use Discover's Saved list.",
        );
      return true;
    },
  };
}
