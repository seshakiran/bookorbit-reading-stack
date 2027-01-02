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
    async latest(signal) {
      const response = await request("/api/v1/library-map/latest", {
        signal: AbortSignal.any([
          signal ?? new AbortController().signal,
          AbortSignal.timeout(20000),
        ]),
      });
      if (response.status === 404 || response.status === 403) return null;
      if (!response.ok)
        throw new Error("Your saved Library Map analysis could not be loaded.");
      const saved = await response.json();
      if (!saved) return null;
      const data = saved.analysis;
      const focus = normalizeBook(data?.focus);
      if (!focus || !Array.isArray(data.connections)) return null;
      // This reads configuration only. Restoring never calls a model or external catalog.
      await this.enableDiscovery(signal);
      const books = data.connections.slice(0, 12).flatMap((relation) => {
        if (relation.provenance !== "ai-interpretation") return [];
        const book = normalizeBook({
          ...relation.book,
          aiConnections: [
            {
              seed: focus.id,
              mode: relation.mode,
              theme: relation.theme,
              reason: relation.reason,
              basis: relation.basis,
            },
          ],
        });
        if (!book || !book.aiConnections.length) return [];
        if (book.origin === "external") remember(book);
        return [book];
      });
      let dataset = { focus, books: [focus] };
      if (focus.origin === "owned")
        dataset = await library.load(focus.id, signal);
      else remember(focus);
      const merged = new Map(dataset.books.map((book) => [book.id, book]));
      for (const book of books) {
        const existing = merged.get(book.id);
        merged.set(
          book.id,
          existing
            ? {
                ...existing,
                links: book.links,
                aiConnections: book.aiConnections,
              }
            : book,
        );
      }
      return {
        ...dataset,
        books: [...merged.values()].slice(0, 180),
        aiModel: String(data.model ?? "Configured model").slice(0, 200),
        savedAt: String(saved.savedAt ?? ""),
        restored: true,
        label: this.label,
      };
    },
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
    async load(id, signal, { recommendations = true } = {}) {
      if (typeof bookId(id) === "number") {
        const local = await library.load(id, signal);
        if (!enabled || !recommendations) return local;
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
      if (!recommendations) return { focus, books: [focus], label: this.label };
      try {
        return {
          focus,
          books: [focus, ...(await suggestions(focus, signal))],
          label: this.label,
        };
      } catch (error) {
        if (signal?.aborted) throw error;
        return {
          focus,
          books: [focus],
          label: this.label,
          notice:
            "The catalog verified this book but could not supply recommendations. You can still request AI analysis explicitly.",
        };
      }
    },
    async analyze(id, candidateIds = [], signal) {
      if (!bookId(id)) throw new Error("Choose a verified book first.");
      const statusResponse = await request("/api/v1/library-map/status", {
        signal: AbortSignal.any([
          signal ?? new AbortController().signal,
          AbortSignal.timeout(20000),
        ]),
      });
      if (statusResponse.status === 404)
        throw new Error("The AI analysis server update is not installed yet.");
      if (!statusResponse.ok)
        throw new Error("Your account cannot access Library Map AI analysis.");
      const status = await statusResponse.json();
      if (!status.ready)
        throw new Error(
          {
            disabled: "Enable Library Map under BookOrbit AI settings first.",
            "no-model": "Choose a model for BookOrbit's Fast AI slot.",
            "catalog-disabled":
              "Enable an external catalog in BookOrbit Discover settings.",
          }[status.reason] ?? "AI analysis is unavailable.",
        );
      const seed =
        typeof bookId(id) === "number"
          ? { bookId: bookId(id) }
          : (() => {
              const [, source, providerId] = String(id).split(":");
              return { source, providerId };
            })();
      const response = await request("/api/v1/library-map/analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...seed,
          candidateIds: [
            ...new Set(
              candidateIds.map(bookId).filter((id) => typeof id === "number"),
            ),
          ].slice(0, 12),
          consent: true,
        }),
        signal: AbortSignal.any([
          signal ?? new AbortController().signal,
          AbortSignal.timeout(100000),
        ]),
      });
      if (!response.ok) {
        let data;
        try {
          data = await response.json();
        } catch {}
        const code = data?.errorCode;
        throw new Error(
          response.status === 429 || code === "LIBRARY_MAP_READER_CAP"
            ? "Your AI allowance or request limit has been reached. Try later or check AI settings."
            : code?.includes("BUDGET")
              ? "BookOrbit's AI spending limit has been reached."
              : response.status === 409
                ? "Another analysis is already running. Please wait."
                : "AI analysis could not finish. Check the configured provider and retry.",
        );
      }
      const data = await response.json();
      if (
        bookId(data.focus?.id) !== bookId(id) ||
        !Array.isArray(data.connections)
      )
        throw new Error("The analysis did not match the selected book.");
      const books = data.connections.slice(0, 12).flatMap((relation) => {
        if (relation.provenance !== "ai-interpretation") return [];
        const book = normalizeBook({
          ...relation.book,
          aiConnections: [
            {
              seed: bookId(id),
              mode: relation.mode,
              theme: relation.theme,
              reason: relation.reason,
              basis: relation.basis,
            },
          ],
        });
        if (!book || !book.aiConnections.length) return [];
        if (book.origin === "external") remember(book);
        return [book];
      });
      return {
        books,
        model: String(data.model ?? "Configured model").slice(0, 200),
        cached: data.cached === true,
        rejectedCount: Number(data.rejectedCount) || 0,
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
