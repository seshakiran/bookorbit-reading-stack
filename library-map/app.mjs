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
  analysisLabel: "Try AI analysis sample",
  async analyze(id) {
    const focus = [...sampleOwned, ...externalBooks].find(
      (book) => book.id === id,
    );
    if (!focus || !["Frankenstein", "Walden"].includes(focus.title))
      throw new Error(
        "The interface sample supports Frankenstein and Walden. The native AI endpoint supports any verified starting book.",
      );
    const examples =
      focus.title === "Frankenstein"
        ? [
            [
              "The Island of Doctor Moreau",
              "closest",
              "Responsibility for created life",
              "A useful comparison is how scientific creators justify experiments and respond to the suffering their work causes.",
            ],
            [
              "On the Origin of Species",
              "unexpected",
              "Creation and natural processes",
              "Compare a fictional act of creating life with a scientific account of how life diversifies without an individual creator.",
            ],
            [
              "The Metamorphosis",
              "unexpected",
              "Identity and exclusion",
              "Both offer a way to ask how a changed body affects recognition, belonging and responsibility toward another person.",
            ],
          ]
        : [
            [
              "Nature",
              "closest",
              "Observation and solitude",
              "Compare the place of solitude and direct observation in the two accounts of a person's relationship with the natural world.",
            ],
            [
              "On the Origin of Species",
              "unexpected",
              "Different uses of observation",
              "A personal experiment in living and an account of biological change offer contrasting ways of turning close observation into an argument.",
            ],
          ];
    const books = examples.flatMap(([title, mode, theme, reason]) => {
      const target = [...sampleOwned, ...externalBooks].find(
        (book) => book.title === title,
      );
      return target
        ? [
            normalizeBook({
              ...target,
              aiConnections: [
                { seed: id, mode, theme, reason, basis: "model-knowledge" },
              ],
            }),
          ]
        : [];
    });
    return {
      books,
      model: "UI sample, no live provider",
      cached: false,
      rejectedCount: 1,
      sample: true,
    };
  },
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
  delete source.analyze;
  delete source.enableDiscovery;
  delete source.disableDiscovery;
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
