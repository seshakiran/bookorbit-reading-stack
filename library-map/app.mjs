import { mountLibraryMap } from "./widget.mjs";
import { demoBooks } from "./demo-catalog.mjs";
import { searchBooks } from "./core.mjs";
const source = {
  label: "Demonstration library · curated sample metadata",
  async search(q) {
    return searchBooks(demoBooks, q);
  },
  async load(id) {
    const focus = demoBooks.find((b) => b.id === id);
    if (!focus)
      throw new Error("Choose a book from the demonstration library.");
    return { focus, books: demoBooks, label: this.label };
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
