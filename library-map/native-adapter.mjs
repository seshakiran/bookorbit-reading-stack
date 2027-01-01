import { normalizeBook, uniqueBooks, MAX_CANDIDATES } from "./core.mjs";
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
