import {
  buildMap,
  layoutGraph,
  statusGroup,
  normalizeBook,
  bookId,
  goodreadsDestination,
} from "./core.mjs";
import { styles } from "./styles.mjs";
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const short = (s, n = 25) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const icon = (name, size = 16) => {
  const paths = {
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
    map: '<circle cx="12" cy="12" r="2"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="6" r="2"/><circle cx="6" cy="20" r="2"/><path d="m6 6 5 5m3 0 4-4M7 18l4-4"/>',
    book: '<path d="M4 4h7l2 2h7v15h-7l-2-2H4zM12 6v14"/>',
    home: '<path d="m3 10 9-7 9 7v11H4V10m5 11v-8h6v8"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    spark:
      '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',
    arrow: '<path d="M18 12H5m6-6-6 6 6 6"/>',
    list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',
    check: '<path d="m5 12 4 4L20 5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? paths.spark}</svg>`;
};
const statusText = (b) =>
  b.origin === "external"
    ? b.saved
      ? "Saved"
      : "Catalog record"
    : { reading: "Reading", read: "Finished", unread: "Unread" }[
        statusGroup(b.status)
      ];
const firstAuthor = (b) => b.authors.join(", ") || "Unknown author";
const goodreadsAction = (book) => {
  const link = goodreadsDestination(book);
  return `<a class="goodreads-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(link.label + ": " + book.title)}">${esc(link.label)} ↗</a>`;
};
function stars() {
  return Array.from(
    { length: 65 },
    (_, i) =>
      `<circle cx="${35 + ((i * 173) % 1140)}" cy="${35 + ((i * 127) % 630)}" r="${i % 7 === 0 ? 1.5 : 0.7}" fill="#9fbc9b" opacity="${i % 5 === 0 ? 0.25 : 0.12}"/>`,
  ).join("");
}
function cover(book, small = false) {
  return `<div class="${small ? "small-cover" : "mini-cover"}" aria-hidden="true">${small ? esc(book.title[0]) : `<small>${esc(firstAuthor(book))}</small><div class="cover-rule"></div><strong>${esc(book.title)}</strong><div class="cover-rule"></div><small>${book.origin === "external" ? "EXTERNAL CATALOG" : "BOOKORBIT LIBRARY"}</small>`}</div>`;
}
export function mountLibraryMap(
  element,
  { source, initialId, standalone = false, onDetails, onFocus } = {},
) {
  if (!element || !source) throw new Error("A library source is required.");
  const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
  const state = {
    aiBusy: false,
    discovery: false,
    scope: "all",
    notice: "",
    mode: "closest",
    status: "all",
    hub: null,
    dataset: null,
    loading: true,
    error: null,
    query: "",
    reader: false,
    history: [],
    camera: { x: 0, y: 0, z: 1 },
  };
  let disposed = false,
    controller,
    sequence = 0,
    searchSequence = 0,
    searchController,
    aiController,
    timer,
    drag,
    modalBook,
    previousFocus;
  const cache = new Map();
  function sidebar() {
    return `<aside class="sidebar" aria-label="BookOrbit preview navigation"><div class="brand"><span class="brand-mark">◉</span>bookorbit</div><div><small>YOUR READING SPACE</small><div class="nav">${icon("home")}Home</div><div class="nav">${icon("book")}My library</div></div><div><small>EXPLORE</small><div class="nav active">${icon("map")}Library Map <b>NEW</b></div><div class="nav">${icon("grid")}Collections</div></div><div class="sidebar-bottom"><span class="avatar">B</span>Demonstration library</div></aside>`;
  }
  function graph(map) {
    const { hubs, nodes } = layoutGraph(map),
      focus = map.focus;
    const lines =
      hubs
        .map(
          (h) =>
            `<line class="connector seed-line" x1="600" y1="350" x2="${h.x}" y2="${h.y}"/>`,
        )
        .join("") +
      nodes
        .map((n) => {
          const h = hubs.find((h) => h.key === n.hub);
          return `<line class="connector" x1="${h.x}" y1="${h.y}" x2="${n.x}" y2="${n.y}"/>`;
        })
        .join("");
    const hubNodes = hubs
      .map(
        (h) =>
          `<g class="hub-node ${state.hub === h.key ? "active" : ""}" role="button" tabindex="0" data-hub="${esc(h.key)}" aria-label="Filter connections by ${esc(h.label)}" aria-pressed="${state.hub === h.key}" transform="translate(${h.x},${h.y})"><circle r="28" fill="transparent"/><path d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2z" fill="#cda778"/><text class="hub-title" text-anchor="middle" y="-22">${esc(short(h.label, 24))}</text><text class="hub-kind" text-anchor="middle" y="24">${esc(h.kind === "tag" ? "TOPIC" : h.kind)}</text></g>`,
      )
      .join("");
    const bookNodes = nodes
      .map(
        (n) =>
          `<g class="book-node" role="button" tabindex="0" data-book="${esc(n.book.id)}" aria-label="Explore ${esc(n.book.title)}" transform="translate(${n.x},${n.y})"><title>${esc(n.book.title + " · " + firstAuthor(n.book) + " · " + n.evidence.map((e) => e.label).join(", "))}</title><circle r="22" fill="transparent"/><circle class="book-dot" r="${statusGroup(n.book.status) === "reading" ? 6 : 4}" fill="${statusGroup(n.book.status) === "read" ? "#78947c" : "#e4dfbf"}"/><text class="book-title" x="${n.side < 0 ? -65 : 65}" text-anchor="${n.side < 0 ? "start" : "end"}" y="23">${esc(short(n.book.title, 29))}</text><text class="book-author" x="${n.side < 0 ? -65 : 65}" text-anchor="${n.side < 0 ? "start" : "end"}" y="39">${esc(short(firstAuthor(n.book), 27))}</text></g>`,
      )
      .join("");
    const words = focus.title.split(" ");
    let linesText = [],
      line = "";
    for (const w of words) {
      if ((line + " " + w).trim().length > 16 && line) {
        linesText.push(line);
        line = w;
      } else line = (line + " " + w).trim();
    }
    if (line) linesText.push(line);
    const seed = `<g transform="translate(537,260)"><rect x="6" y="8" width="125" height="180" rx="4" fill="#0d1e18" opacity=".6"/><rect width="125" height="180" rx="3" fill="#c3be94"/><rect x="5" y="4" width="115" height="172" fill="#314a3c"/><rect x="13" y="13" width="99" height="154" fill="none" stroke="#bfb58a" stroke-width=".6"/><text x="63" y="37" text-anchor="middle" fill="#c7c098" font-size="7" letter-spacing="1">${esc(short(firstAuthor(focus).toUpperCase(), 22))}</text><path d="M40 53h46M40 138h46" stroke="#a6a877" stroke-width=".6"/><text x="63" y="${78 - (linesText.length - 2) * 5}" text-anchor="middle" fill="#ebe5bb" style="font-family:Georgia,serif;font-size:18px">${linesText
      .slice(0, 4)
      .map((s, i) => `<tspan x="63" dy="${i ? 22 : 0}">${esc(s)}</tspan>`)
      .join(
        "",
      )}</text><text x="63" y="154" text-anchor="middle" fill="#c7c098" font-size="6" letter-spacing="2">${focus.origin === "external" ? "EXTERNAL CATALOG" : "YOUR LIBRARY"}</text><rect x="23" y="192" width="80" height="23" rx="11" fill="#354b3b" stroke="#7a916c" stroke-width=".5"/><circle cx="37" cy="203" r="3" fill="#dfbf8b"/><text x="68" y="207" fill="#cbd4b8" text-anchor="middle" font-size="10">${statusText(focus)}</text></g>`;
    const empty = nodes.length
      ? ""
      : `<text x="600" y="550" text-anchor="middle" fill="#cbd4b8" font-size="16">${state.aiBusy ? "Finding and verifying this book’s connections…" : "No connections in this view. Try AI analysis or another view."}</text>`;
    return `<svg class="graph" viewBox="0 0 1200 700" role="group" aria-label="Book connections graph. Choose a book to recenter or a topic to filter."><g class="camera" transform="translate(${state.camera.x},${state.camera.y}) translate(600,350) scale(${state.camera.z}) translate(-600,-350)">${stars()}${lines}${hubNodes}${bookNodes}${seed}${empty}</g></svg>`;
  }
  function render() {
    if (disposed) return;
    const saved = root.activeElement?.dataset?.focus;
    let body = "";
    if (state.error) {
      body = `<section class="error" role="alert"><h2>We couldn’t load your library</h2><p>${esc(state.error)}</p><button class="details-btn" data-action="retry">Try again</button></section>`;
    } else if (!state.dataset) {
      body = `<section class="error"><h2>Which book would you like to explore?</h2><p>Search by title or author above. Choose a starting book to see related books and the reason for each connection.</p><p>External catalogs include books you do not own. No book is downloaded by exploring the map.</p></section>`;
    } else {
      const map = buildMap(state.dataset.books, state.dataset.focus.id, state),
        focus = map.focus;
      const visible = layoutGraph(map).nodes.length;
      body = `<div class="toolbar"><div class="modes" role="group" aria-label="Connection mode"><button class="mode ${state.mode === "closest" ? "selected" : ""}" data-mode="closest" data-focus="closest" aria-pressed="${state.mode === "closest"}">${icon("map", 14)}Closest</button><button class="mode ${state.mode === "unexpected" ? "selected" : ""}" data-mode="unexpected" data-focus="unexpected" aria-pressed="${state.mode === "unexpected"}">${icon("spark", 14)}Unexpected</button></div><div class="filter-row" role="group" aria-label="Reading status">${[
        ["all", "All"],
        ["unread", "Unread"],
        ["external", "Outside"],
        ["reading", "Reading"],
        ["read", "Finished"],
      ]
        .map(
          ([k, label]) =>
            `<button class="filter ${state.status === k ? "selected" : ""}" data-status="${k}" data-focus="${k}" aria-pressed="${state.status === k}">${label}<span>${map.counts[k]}</span></button>`,
        )
        .join(
          "",
        )}${state.hub ? '<button class="clear-hub" data-action="clear-hub">Clear topic ×</button>' : ""}</div></div>
   <div class="workspace ${state.loading ? "loading" : ""}" aria-busy="${state.loading}"><section class="map-card" aria-label="Library relationship map"><div class="map-top"><div><div class="map-caption">${state.mode === "closest" ? "FOLLOW THE FAMILIAR" : "FIND A DIFFERENT PERSPECTIVE"}</div><div class="map-title">${state.mode === "closest" ? "Books connected to your starting point" : "A connection you might have missed."}</div></div><button class="back" data-action="back" ${state.history.length ? "" : "disabled"}>${icon("arrow", 13)}Back</button></div>${graph(map)}<div class="graph-bottom"><span class="legend"><i class="dot reading"></i>Reading</span><span class="legend"><i class="dot"></i>Unread</span><span class="legend"><i class="dot read"></i>Finished</span><span class="legend-note">Select a book or topic to explore</span><div class="graph-actions"><button class="icon-btn" data-action="zoom-out" aria-label="Zoom out">−</button><button class="icon-btn" data-action="reset" aria-label="Reset graph view">⊙</button><button class="icon-btn" data-action="zoom-in" aria-label="Zoom in">+</button></div></div></section>
   <aside class="details"><section class="focus-card"><div class="section-label">YOUR STARTING POINT</div>${cover(focus)}<h2>${esc(focus.title)}</h2><p class="author">${esc(firstAuthor(focus))}${focus.year ? " · " + esc(focus.year) : ""}</p><span class="status-badge"><i class="dot reading"></i>${statusText(focus)}</span><p class="description">${state.mode === "closest" ? "Closest shows specific shared metadata and separately labeled catalog recommendations. A line is a relationship, not a reading order." : "Follow a shared topic into a different genre. Every connection has a reason."}</p><div class="tags">${focus.genres
     .slice(0, 3)
     .map((g) => `<span class="tag">${esc(g)}</span>`)
     .join(
       "",
     )}</div><button class="details-btn" data-action="details">${focus.origin === "external" ? "View catalog record" : "View book details"} ↗</button>${source.canSave?.(focus) ? `<button class="details-btn" data-action="save" ${focus.saved ? "disabled" : ""}>${focus.saved ? "Saved in Discover" : "Save in Discover"}</button>` : ""}${goodreadsAction(focus)}${focus.links
     .filter((link) => link.source !== "goodreads")
     .map(
       (link) =>
         `<a class="catalog-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">Source: ${esc(link.source)}</a>`,
     )
     .join(
       "",
     )}</section><section class="insight"><div class="section-label">${state.mode === "closest" ? "A GOOD PLACE TO START" : "TAKE THE SCENIC ROUTE"}</div><div class="insight-title">${state.mode === "closest" ? "Something familiar. Something new." : "Different shelves. Shared ideas."}</div><p>${state.dataset.aiModel ? "AI connections are interpretations. Catalog links verify book identity, not the interpretation. " : ""}${state.mode === "closest" ? "Shared labels are metadata evidence. Catalog recommendations mean the source suggests the book, without establishing a theme or influence." : "Metadata matches cross known genres. AI connections suggest a specific contrasting perspective and are labeled as interpretations."}</p></section></aside></div>
   ${state.dataset.limited ? '<div class="banner">Showing a bounded set of related titles. Search for a book to explore a different neighborhood.</div>' : ""}
   <section class="list-panel" aria-label="Connected books"><div class="list-heading"><h2>${state.mode === "closest" ? "Your next chapter" : "Unexpected connections"} <span class="sub">${map.total ? "· " + map.total + " connections" : ""}</span></h2><button class="view-toggle" data-action="reader" aria-pressed="${state.reader}">${icon(state.reader ? "map" : "list", 12)} ${state.reader ? "Graph view" : "List view"}</button></div><div class="connection-grid">${
     map.results
       .map(
         (r) =>
           `<article class="connection-item"><button class="connection" data-book="${esc(r.book.id)}" aria-label="Explore ${esc(r.book.title)}">${cover(r.book, true)}<span style="min-width:0"><strong>${esc(r.book.title)}</strong><small>${esc(firstAuthor(r.book))}</small><small class="origin">${r.book.origin === "external" ? (r.book.saved ? "Saved · external catalog" : "External catalog record") : "In your library"}</small><small class="reason">${esc(
             r.evidence
               .slice(0, 2)
               .map((e) => e.explanation ?? e.label)
               .join(" "),
           )}</small></span></button>${r.evidence.some((e) => e.kind === "ai") ? `<small class="ai-source-note">AI interpretation · ${r.evidence.find((e) => e.kind === "ai").basis === "model-knowledge" ? "Model knowledge; catalog verifies identity" : "Based on supplied catalog metadata"}${r.book.links.map((link) => ` · <a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.source)} record ↗</a>`).join("")}</small>` : ""}${goodreadsAction(r.book)}</article>`,
       )
       .join("") ||
     '<p class="sub">No books match this view. Try All or another starting point.</p>'
   }</div></section><div class="bottom-note"><span>${visible} books on the graph · Specific metadata matches and source recommendations · ${state.dataset.aiModel ? "AI interpretations labeled separately" : "AI has not been run"}</span><span>${esc(state.dataset.label ?? source.label ?? "Library")}</span></div>`;
    }
    root.innerHTML = `<style>${styles}</style><div class="shell ${state.reader ? "reader" : ""}">${standalone ? sidebar() : ""}<main class="content"><div class="breadcrumb"><span>Library</span><span>›</span><span>Explore</span><span>›</span><span>Library Map</span>${standalone ? '<span class="preview-label">Working preview</span>' : ""}</div><header class="heading"><div><div class="eyebrow">FOLLOW YOUR CURIOSITY</div><h1>Library Map<span style="color:#9aaa8f">.</span></h1><p class="sub">Start with a book. Discover what connects to it, inside and beyond your library.</p></div><div class="search-wrap"><span class="search-icon">${icon("search", 16)}</span><input class="search" type="search" aria-label="Find a book, author or topic" placeholder="Search a book title or author" value="${esc(state.query)}" autocomplete="off"/><button class="search-submit" data-action="search">Search${state.discovery ? " catalogs" : " library"}</button><div class="search-results" aria-label="Search results"></div></div></header><div class="discovery-controls">${source.analyze ? '<p class="sub">Click a book to make it the center and automatically find its AI connections, inside or beyond your library. This uses your configured AI provider and allowance; only catalog metadata is sent. Previously analyzed books reuse this visit’s results.</p>' : ""}${source.enableDiscovery ? `<button class="details-btn" data-action="discovery" aria-pressed="${state.discovery}">${state.discovery ? "External discovery enabled · Turn off" : "Explore beyond my library"}</button>` : ""}<p class="sub">${state.discovery ? "Search sends the title to your enabled BookOrbit catalog sources when you press Search or Enter. Suggestions may be ebooks or audiobooks. No automatic downloads." : "Library-only until you choose external discovery. Generic labels do not count as connections."}</p>${source.analyze && state.dataset ? `<button class="details-btn ai-button" data-action="analyze" ${state.aiBusy ? "disabled" : ""}>${state.aiBusy ? "Analyzing and verifying books…" : (source.analysisLabel ?? "Analyze connections with AI")}</button><p class="sub">${source.analysisLabel ? "Local interface sample only. No model or catalog is contacted and no AI allowance is used." : "This sends titles, authors, subjects and short catalog summaries to your configured AI provider and asks enabled catalog sources to verify suggestions. Uses your AI allowance. Reading progress, highlights and book files are excluded."}</p>` : ""}<div class="filter-row" aria-label="Book location">${[
      ["all", "All books"],
      ["owned", "In my library"],
      ["saved", "Saved in this map"],
    ]
      .map(
        ([k, label]) =>
          `<button class="filter ${state.scope === k ? "selected" : ""}" data-scope="${k}" aria-pressed="${state.scope === k}">${label}</button>`,
      )
      .join(
        "",
      )}</div>${state.notice || state.dataset?.notice ? `<p class="banner" role="status">${esc(state.notice || state.dataset.notice)}</p>` : ""}</div><div class="sr" role="status" aria-live="polite">${state.dataset ? esc(state.dataset.focus.title) + " · " + state.mode + " connections" : ""}</div>${body}</main></div>`;
    if (saved)
      root
        .querySelector(`[data-focus="${saved}"]`)
        ?.focus({ preventScroll: true });
  }
  async function select(id, remember = true, { analyze = false } = {}) {
    if (
      analyze &&
      state.dataset?.focus.id === bookId(id) &&
      (state.aiBusy || state.dataset.aiModel)
    )
      return;
    aiController?.abort();
    searchController?.abort();
    searchSequence++;
    clearTimeout(timer);
    state.aiBusy = false;
    const n = ++sequence;
    controller?.abort();
    controller = new AbortController();
    state.loading = true;
    state.error = null;
    state.notice = "";
    render();
    try {
      const data =
        cache.get(bookId(id)) ??
        (await source.load(bookId(id), controller.signal, {
          recommendations: !analyze,
        }));
      if (disposed || n !== sequence) return;
      if (!normalizeBook(data.focus) || !Array.isArray(data.books))
        throw new Error("This book is not available.");
      if (
        remember &&
        state.dataset?.focus.id !== data.focus.id &&
        state.dataset
      )
        state.history.push(state.dataset.focus.id);
      state.history = state.history.slice(-20);
      state.dataset = data;
      cache.set(data.focus.id, data);
      if (cache.size > 20) cache.delete(cache.keys().next().value);
      state.hub = null;
      if (analyze) {
        state.mode = "closest";
        state.scope = "all";
        state.status = "all";
      }
      state.camera = { x: 0, y: 0, z: 1 };
      state.loading = false;
      state.query = "";
      render();
      onFocus?.(data.focus.id);
      if (analyze && source.analyze) {
        if (data.aiModel) {
          state.notice = `Reusing this visit’s analysis · ${data.aiModel}. Connections are AI interpretations.`;
          render();
        } else await analyzeFocus();
      }
    } catch (e) {
      if (n !== sequence || disposed || e.name === "AbortError") return;
      state.loading = false;
      state.error = e.message || "Please retry.";
      render();
    }
  }
  async function search() {
    const n = ++searchSequence;
    const q = state.query;
    const box = root.querySelector(".search-results");
    try {
      searchController?.abort();
      searchController = new AbortController();
      box.textContent = "Searching…";
      const found = await source.search(q, searchController.signal);
      if (disposed || n !== searchSequence || q !== state.query) return;
      box.innerHTML = found.length
        ? found
            .map(
              (b) =>
                `<button class="search-result" data-book="${esc(b.id)}"><strong>${esc(b.title)}</strong><small>${esc(firstAuthor(b))} · ${b.origin === "external" ? "Catalog record; ownership unverified" : "In your library"}</small></button>`,
            )
            .join("")
        : '<div class="search-result">No matching books. Try another title or author.</div>';
    } catch {
      if (box && !disposed && n === searchSequence && q === state.query)
        box.textContent =
          "Search could not finish. Try your library or retry later.";
    }
  }
  function modal(book) {
    modalBook = book;
    previousFocus = root.activeElement;
    const overlay = document.createElement("div");
    overlay.className = "modal-backdrop";
    overlay.innerHTML = `<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="book-dialog-title"><h2 id="book-dialog-title">${esc(book.title)}</h2><p>${esc(firstAuthor(book))}</p><p>${esc(book.genres.join(" · "))}</p><div class="tags">${book.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div><p>${esc(statusText(book))} · ${book.origin === "external" ? "External catalog metadata" : "Library metadata"}</p>${goodreadsAction(book)}${book.links
      .filter((link) => link.source !== "goodreads")
      .map(
        (link) =>
          `<a class="catalog-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(link.source)} catalog record ↗</a>`,
      )
      .join(
        "",
      )}<button data-action="close-dialog">Close details</button></section>`;
    root.append(overlay);
    overlay.querySelector("button").focus();
  }
  function closeModal() {
    root.querySelector(".modal-backdrop")?.remove();
    modalBook = null;
    previousFocus?.focus();
  }
  function changeCamera() {
    const c = root.querySelector(".camera");
    if (c)
      c.setAttribute(
        "transform",
        `translate(${state.camera.x},${state.camera.y}) translate(600,350) scale(${state.camera.z}) translate(-600,-350)`,
      );
  }
  function click(event) {
    const t = event.target.closest?.("button,[data-book],[data-hub]");
    if (!t) return;
    if (t.dataset.book) {
      void select(bookId(t.dataset.book), true, { analyze: true });
      return;
    }
    if (t.dataset.hub) {
      state.hub = state.hub === t.dataset.hub ? null : t.dataset.hub;
      render();
      return;
    }
    if (t.dataset.scope) {
      state.scope = t.dataset.scope;
      render();
      return;
    }
    if (t.dataset.mode) {
      state.mode = t.dataset.mode;
      state.hub = null;
      render();
      return;
    }
    if (t.dataset.status) {
      state.status = t.dataset.status;
      render();
      return;
    }
    const action = t.dataset.action;
    if (action === "analyze") {
      void analyzeFocus();
      return;
    }
    if (action === "search") {
      search();
      return;
    }
    if (action === "discovery") {
      void toggleDiscovery();
      return;
    }
    if (action === "save") {
      void saveFocus();
      return;
    }
    if (action === "back" && state.history.length) {
      select(state.history.pop(), false);
      return;
    }
    if (action === "reader") {
      state.reader = !state.reader;
      render();
      return;
    }
    if (action === "clear-hub") {
      state.hub = null;
      render();
      return;
    }
    if (action === "retry") {
      if (state.dataset) select(state.dataset.focus.id, false);
      else start();
      return;
    }
    if (action === "details") {
      if (onDetails && state.dataset.focus.origin !== "external")
        onDetails(state.dataset.focus.id);
      else modal(state.dataset.focus);
      return;
    }
    if (action === "close-dialog") {
      closeModal();
      return;
    }
    if (action === "reset") {
      state.camera = { x: 0, y: 0, z: 1 };
      changeCamera();
    }
    if (action === "zoom-in" || action === "zoom-out") {
      state.camera.z = Math.max(
        0.65,
        Math.min(1.8, state.camera.z + (action === "zoom-in" ? 0.15 : -0.15)),
      );
      changeCamera();
    }
  }
  function keydown(event) {
    if (event.key === "Enter" && event.target.matches?.(".search")) {
      event.preventDefault();
      search();
      return;
    }
    if (event.key === "Escape") {
      closeModal();
      root.querySelector(".search-results")?.replaceChildren();
      return;
    }
    if (modalBook && event.key === "Tab") {
      event.preventDefault();
      root.querySelector('[data-action="close-dialog"]')?.focus();
      return;
    }
    if (
      ["Enter", " "].includes(event.key) &&
      event.target.matches?.('g[role="button"]')
    ) {
      event.preventDefault();
      click(event);
    }
  }
  function input(event) {
    if (!event.target.matches(".search")) return;
    state.query = event.target.value;
    clearTimeout(timer);
    if (!state.discovery) timer = setTimeout(search, 180);
  }
  function focus(event) {
    if (event.target.matches(".search") && !state.discovery) search();
  }
  function pointerDown(event) {
    if (
      event.button !== 0 ||
      !event.target.closest?.(".graph") ||
      event.target.closest?.("[data-book],[data-hub]")
    )
      return;
    const svg = event.target.closest(".graph");
    drag = {
      x: event.clientX,
      y: event.clientY,
      camera: { ...state.camera },
      scale: 1200 / svg.getBoundingClientRect().width,
    };
    svg.setPointerCapture(event.pointerId);
  }
  function pointerMove(event) {
    if (!drag) return;
    state.camera.x = drag.camera.x + (event.clientX - drag.x) * drag.scale;
    state.camera.y = drag.camera.y + (event.clientY - drag.y) * drag.scale;
    changeCamera();
  }
  function pointerUp() {
    drag = null;
  }
  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  root.addEventListener("input", input);
  root.addEventListener("focusin", focus);
  root.addEventListener("pointerdown", pointerDown);
  root.addEventListener("pointermove", pointerMove);
  root.addEventListener("pointerup", pointerUp);
  root.addEventListener("pointercancel", pointerUp);
  async function analyzeFocus() {
    if (state.aiBusy || !state.dataset || !source.analyze) return;
    const dataset = state.dataset;
    aiController?.abort();
    aiController = new AbortController();
    const signal = aiController.signal;
    state.aiBusy = true;
    state.notice = "";
    render();
    try {
      if (!state.discovery && source.enableDiscovery) {
        await source.enableDiscovery(signal);
        if (disposed || signal.aborted || dataset !== state.dataset) return;
        state.discovery = true;
      }
      const analysis = await source.analyze(
        dataset.focus.id,
        dataset.books
          .map((book) => book.id)
          .filter((id) => typeof id === "number" && id !== dataset.focus.id)
          .slice(0, 12),
        signal,
      );
      if (disposed || signal.aborted || dataset !== state.dataset) return;
      const merged = new Map(dataset.books.map((book) => [book.id, book]));
      for (const book of analysis.books) {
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
      dataset.books = [...merged.values()].slice(0, 180);
      dataset.aiModel = analysis.model;
      cache.set(dataset.focus.id, dataset);
      state.hub = null;
      state.notice = `${analysis.cached ? "Cached analysis" : "Analysis complete"} · ${analysis.model}. Connections are AI interpretations. ${analysis.rejectedCount ? analysis.rejectedCount + " unverified or unsupported suggestions were omitted." : "Only verified catalog records or accessible library books are shown."}${analysis.sample ? " Sample response for UI testing; no live model was called." : ""}`;
    } catch (error) {
      if (!signal.aborted && !disposed) state.notice = error.message;
    } finally {
      if (
        !disposed &&
        signal === aiController?.signal &&
        dataset === state.dataset
      ) {
        state.aiBusy = false;
        render();
      }
    }
  }
  async function toggleDiscovery() {
    aiController?.abort();
    state.aiBusy = false;
    controller?.abort();
    searchController?.abort();
    sequence++;
    searchSequence++;
    clearTimeout(timer);
    state.notice = "";
    try {
      if (!state.discovery) {
        if (!source.enableDiscovery)
          throw new Error(
            "External discovery is not available for this source.",
          );
        await source.enableDiscovery();
        if (disposed) return;
        state.discovery = true;
      } else {
        source.disableDiscovery?.();
        state.discovery = false;
        if (state.dataset?.focus.origin === "external") state.dataset = null;
      }
      cache.clear();
      state.history = [];
      if (state.dataset) await select(state.dataset.focus.id, false);
    } catch (error) {
      state.notice = error.message;
    }
    state.loading = false;
    render();
  }
  async function saveFocus() {
    const dataset = state.dataset;
    try {
      await source.save(dataset.focus);
      if (disposed || dataset !== state.dataset) return;
      dataset.focus.saved = true;
      state.notice = "Saved in BookOrbit Discover. Reading state is unchanged.";
    } catch (error) {
      if (!disposed) state.notice = error.message;
    }
    render();
  }
  async function start() {
    try {
      const first = initialId;
      if (disposed) return;
      if (source.latest) {
        const n = ++sequence;
        controller = new AbortController();
        const saved = await source.latest(controller.signal);
        if (disposed || n !== sequence) return;
        if (saved && (!first || bookId(first) === saved.focus.id)) {
          state.dataset = saved;
          state.discovery = true;
          state.loading = false;
          cache.set(saved.focus.id, saved);
          state.notice = `Your saved AI analysis · ${saved.aiModel}. Connections are AI interpretations. Goodreads links open the book's catalog record; opening Library Map does not run a new analysis.`;
          render();
          onFocus?.(saved.focus.id);
          return;
        }
      }
      if (!first) {
        state.error = null;
        state.loading = false;
        render();
        return;
      }
      await select(first, false);
    } catch (e) {
      if (disposed) return;
      state.error = e.message;
      state.loading = false;
      render();
    }
  }
  render();
  start();
  return {
    select,
    dispose() {
      disposed = true;
      sequence++;
      controller?.abort();
      searchController?.abort();
      aiController?.abort();
      clearTimeout(timer);
      for (const [type, fn] of [
        ["click", click],
        ["keydown", keydown],
        ["input", input],
        ["focusin", focus],
        ["pointerdown", pointerDown],
        ["pointermove", pointerMove],
        ["pointerup", pointerUp],
        ["pointercancel", pointerUp],
      ])
        root.removeEventListener(type, fn);
      root.replaceChildren();
    },
  };
}
