import { mountLibraryMap } from "./widget.mjs";
import { demoBooks } from "./demo-catalog.mjs";
import { searchBooks, normalizeBook } from "./core.mjs";
const sampleOwned = demoBooks.filter(
  (book) => !["Walden", "The Metamorphosis"].includes(book.title),
);
const externalBooks = [
  {
    ...demoBooks.find((b) => b.title === "Walden"),
    id: "external:goodreads:16902",
    title: "Walden",
    authors: ["Henry David Thoreau"],
    genres: ["Nature writing"],
    tags: ["Nature", "Isolation"],
    links: [{ source: "goodreads", id: "16902" }],
    status: "external",
  },
  {
    ...demoBooks.find((b) => b.title === "The Metamorphosis"),
    id: "external:goodreads:485894",
    title: "The Metamorphosis",
    authors: ["Franz Kafka"],
    genres: ["Modernist fiction"],
    tags: ["Identity", "Isolation", "Responsibility"],
    links: [{ source: "goodreads", id: "485894" }],
    status: "external",
  },
].map(normalizeBook);
let beyond = false;
const source = {
  label:
    "Demonstration library · curated sample metadata · no live catalog or AI",
  async enableDiscovery() {
    beyond = true;
  },
  disableDiscovery() {
    beyond = false;
  },
  async search(q) {
    return searchBooks(
      beyond ? [...sampleOwned, ...externalBooks] : demoBooks,
      q,
    );
  },
  async load(id) {
    const books = beyond ? [...sampleOwned, ...externalBooks] : sampleOwned;
    const focus = books.find((b) => b.id === id);
    if (!focus)
      throw new Error("Choose a book from the demonstration library.");
    return {
      focus,
      books,
      label: this.label,
      notice: beyond
        ? "Interactive sample: outside titles and topics are curated fixtures, not live catalog search or AI output."
        : undefined,
    };
  },
};
let data = demoBooks;
if (new URLSearchParams(location.search).get("library") === "local") {
  const res = await fetch("/local-catalogue");
  if (!res.ok) throw new Error("No private catalog snapshot is configured.");
  const local = await res.json();
  data = local.books;
  source.label = "Your local BookOrbit snapshot";
  source.search = async (q) => searchBooks(data, q);
  source.load = async (id) => {
    const focus = data.find((b) => Number(b.id) === id);
    if (!focus) throw new Error("Book unavailable.");
    return {
      focus,
      books: data,
      label: source.label,
      limited: Boolean(local.limited),
    };
  };
}
mountLibraryMap(document.querySelector("#app"), {
  source,
  initialId:
    Number(new URLSearchParams(location.search).get("book")) || data[0]?.id,
  standalone: true,
});
