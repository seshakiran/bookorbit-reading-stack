# Library Map preview

Library Map adds an original, metadata-based graph across books in your library.
It is separate from BookOrbit's existing within-book Constellations feature.
This is a review build. No production deployment or reader update is included.

## Try it

Requires Node 22 or newer, with no npm dependencies:

```sh
node library-map/preview-server.mjs
```

Open <http://127.0.0.1:4187>. The server binds only to this computer's loopback
interface. The default catalog contains public-domain titles with curated sample
metadata and fictional reading statuses. Its typographic covers are original
placeholders. It does not connect to a production server or contain your library.
The sidebar in the standalone preview is illustrative; the graph controls work.

Try Closest, Unexpected, a topic, a connected book, Back, search, status filters,
zoom and List view. Each connection names its shared metadata. Selecting a book
only explores its relationships; it does not open the reader or change progress.

An optional private metadata snapshot can be supplied through
`LIBRARY_MAP_CATALOG=/path/outside/the/repository/catalog.json`, containing
`{"books":[...]}` with the same metadata fields as the demo. Open
`/?library=local`. The preview strips unrecognized fields and caps this at 180
records. Keep snapshots outside the repository. This option is a local preview,
not a sync service or complete-library recommendation engine.

## Connection rules and limits

- Closest ranks exact shared series (10), author (8), topic/tag (5) and genre (2).
  Broad labels such as Fiction and Science fiction have weight 0.35.
- Unexpected requires a shared, specific topic/tag and no shared author, series
  or genre. It is an explainable cross-genre view, not a random selection or an
  AI claim about books' contents. Missing tags can yield an empty view.
- Matching normalizes case and Unicode, then compares exact labels. It does not
  infer synonyms or claim that absence of metadata means books are unrelated.
- The native adapter makes one permission-checked book-detail request and at
  most four permission-filtered catalog queries, each limited to 40 cards and
  12 filter values. It uses zero-based pagination and the existing `dir` sort
  contract. Search returns at most 12 cards. No embeddings are required.
- The graph shows at most 12 books and six hubs. The connection list shows up to
  12 results. Counts describe the bounded candidate neighborhood, not the whole
  library. Some list results can fall outside the six graph hubs. A truncation
  notice appears when a candidate query reports more than 40 matching books.
- Different edition IDs remain distinct. No edition merge or progress conversion
  happens. Metadata, including read status, is used only for display/filtering.

## Native website integration

The integration targets the source pinned in `native/versions.json`:
`d4463fbcbf0117da7fc669faf0642a3b81da0cde` (BookOrbit 3.14.0).
Prepare it in a disposable checkout first:

```sh
python3 scripts/apply_library_map.py /path/to/bookorbit-source
python3 scripts/apply_library_map.py /path/to/bookorbit-source --apply --backup /path/to/new-source-backup
```

The helper verifies hashes of the router, sidebar and English locale, prepares
all output before writing, and refuses unknown local changes. It adds a lazy
`/library-map` route, sidebar entry and Vue wrapper. `?book=123` selects a book.
Repeat application is idempotent. Every application requires a new source backup
directory outside the checkout. Restore backed-up source files and remove only
the paths listed in `created-files.txt` to undo it, then rebuild separately.

The wrapper injects BookOrbit's existing authenticated `api` helper. Auth refresh,
accessible libraries and account content filters remain controlled by the server.
No new credentials or public API are introduced. Only GET book details with
`deferReadAloudSync=true` and POST `/api/v1/books/query` are allowed by the adapter.
That POST performs a catalog SELECT. The map never calls progress, annotations,
status updates, uploads, sync jobs or lifecycle endpoints. Normalization discards
percentages, annotations, file paths, pairing and other private runtime fields.

The renderer is shared with the standalone preview through an isolated shadow
root. Its styling is a prototype rather than a conversion to upstream Tailwind
theme tokens. Interface copy is currently English; the sidebar has an English
fallback label. Native build, upstream style/lint alignment, theme integration
and authenticated end-to-end checks must precede production deployment. The
helper never builds, restarts services, changes version pins or deploys anything.
The existing Mac mini remains unchanged during review.

## Website, iPhone, iPad and KOReader

The interactive graph is a website feature. The responsive preview can be used
in desktop browsers and, once deployed, Safari on iPhone and iPad. It is not
being added automatically to a separate native iOS reading application.

KOReader plugins use Lua widgets and cannot render this Vue/SVG web interface
inside the reader. A companion Library Map list could reuse the same connection
rules with e-ink-friendly selection and download actions, but that plugin view
has not been implemented. The preview's List view is a website accessibility
alternative, not an installed KOReader feature. No reader settings are changed.

## Omnilegent review update

Omnilegent means someone who reads everything, or reads widely. Its library
Constellations screen inspired the discovery concept. This implementation uses
original code, layout and styles, and does not reuse Omnilegent application code
or branding. The screenshot demonstrates a feature, not permission or technical
instructions.

| Feature considered                    | Current decision                                          |
| ------------------------------------- | --------------------------------------------------------- |
| Book/author/topic graph               | Implemented in the review preview                         |
| Closest and Unexpected                | Implemented with explicit metadata evidence               |
| Search and reading-status filters     | Implemented                                               |
| Spines / shelf visualization          | Deferred                                                  |
| Owned/unread/borrow/free availability | Deferred; needs reliable availability metadata            |
| Loans, people and social feed         | Deferred; outside this personal reading workflow          |
| External catalog discoveries          | Deferred; first version explores accessible library books |
| Highlights as graph connections       | Deferred; annotation text is never loaded by this version |

Public product references: [Omnilegent](https://omnilegent.com/) and
[Omnilegent Constellations feedback](https://feedback.omnilegent.com/).

## Verification

```sh
node --test library-map/tests/*.test.mjs
python3 scripts/test_library_map_integration.py
python3 scripts/check_public_tree.py
python3 scripts/validate.py
```

Core tests cover explainable ranking, cross-genre exclusions, bounds, missing
metadata, distinct editions and dropping private reading fields. Adapter tests
cover the exact request contract, read-route restrictions, access denial and
aborts. HTTP tests cover static-file restrictions, loopback Host checks and no
write routes. The integration test requires a local reviewed source checkout,
passed with `--source`, for an additional real-source apply/idempotency check.
Production sync and physical KOReader behavior are outside these preview tests.
