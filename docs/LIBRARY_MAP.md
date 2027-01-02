# Library Map

Library Map adds an original, metadata-based graph across books in your library.
It is separate from BookOrbit's existing within-book Constellations feature.
The native installation now runs the expanded website and AI backend. The
standalone preview remains available for demonstrations. The optional reader
companion is prepared in source; it is not installed on the physical e-reader.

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
  Broad labels such as General, Fiction and Science fiction are ignored in the expanded preview. The deployed initial revision gave some broad labels weight 0.35.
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
No new credentials or public API are introduced. In library-only mode, the adapter uses GET book details with
`deferReadAloudSync=true` and POST `/api/v1/books/query`. Expanded external
discovery adds the existing routes described below.
That POST performs a catalog SELECT. The map never calls progress, annotations,
status updates, uploads, sync jobs or lifecycle endpoints. Normalization discards
percentages, annotations, file paths, pairing and other private runtime fields.

The renderer is shared with the standalone preview through an isolated shadow
root. Its original styling remains separate from upstream Tailwind theme tokens.
Interface copy is currently English; the sidebar has an English fallback label.
The source-integration helper above only prepares source: it never builds,
restarts services, changes version pins or deploys anything. Full upstream theme
and localization integration remain future work.

## Frontend-only native deployment

The original native installation was deployed on January 1, 2027 using feature
revision `64059fbb15c1002757253a2a1f43596afd2f7b7f`, with the backend still pinned
to BookOrbit 3.14.0. The complete client was built from a copy of the installed
source, preserving its existing local frontend and shared-type changes. The
backend and KOReader plugin were not rebuilt or replaced.

`scripts/deploy_library_map.py` supports the reviewed native layout where
`server/public` is a symlink. It separates preparation from activation:

```sh
python3 scripts/deploy_library_map.py prepare --native /path/to/native --release /path/to/native/releases/library-map-version --backup /path/to/native/backups/private-backup
python3 scripts/deploy_library_map.py activate --native /path/to/native --release /path/to/native/releases/library-map-version --backup /path/to/native/backups/private-backup
```

Preparation requires a prior private archive from `native/backup.py`, plus a
`database-backup.json` record in the supplied backup directory containing the
archive's absolute `file` path and `sha256`. It verifies the archive includes the
BookOrbit database dump, backs up the current web assets, copies installed source
into the new release, applies the guarded integration, and runs formatting,
targeted ESLint, the complete client type check and Vite production build. It
reuses installed dependencies and retains old hashed assets for open tabs.

Activation verifies the prepared asset hashes and current static link. It then
atomically replaces only `server/public` with a link to the prepared release.
The old client build is retained. The helper compares deterministic hashes of
reading/job table rows before and after activation, verifies backend/reader code
and configuration hashes, and requires the same listening backend PID. It runs
no service restart, migration, sync or job API. A failed activation check restores
the previous static link and leaves reading data untouched.

The private release record `prepared.json` stores `public_link`, `dist`, source
and data fingerprints; `activated.json` records the completed preservation check.
The backup directory contains `frontend-before.tar.gz` and the database archive
record. For a code-only rollback, create a temporary symlink beside
`server/public` using the previous `public_link` value and atomically replace
`server/public` with it. Do not restore a database to roll back this frontend.
A future upstream installation may replace this optional static link; keep the
private release and backup records with the native installation.

On the original installation, full client type checking, targeted lint and the
production build passed. The native adapter successfully queried the real,
authenticated catalog. All **38 reading/job table fingerprints** matched after
that test, across activation and during final verification. Backend PID,
configuration and served reader-plugin code stayed unchanged. The deployed map
chunk returned HTTP 200 and matched its prepared hash; an unauthenticated browser
reached the expected sign-in page. The standalone graph interactions were tested
in a browser; a fully signed-in production browser session was not exercised.
Private addresses, credentials, library contents and backup paths are omitted
from this public record.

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

## Expanded discovery

The expanded website addresses the misleading `1776` example: `General`, `Fiction`,
`Science fiction`, `History`, `United States`, and other broad labels no longer create graph edges. The
native route starts with a search prompt rather than selecting the first
alphabetical title. A connection is not an instruction to read books in order.

Select **Explore beyond my library**, then search a title or author and press
**Search catalogs** or Enter. The native adapter checks `/discover/status` and
uses only the enabled Audible/Goodreads sources, through BookOrbit's existing
metadata-search SSE route. The reader must have `DiscoverExternal` permission.
Typing alone does not contact external catalogs. Selecting a seed while external
discovery is enabled asks those sources for recommendations. Disabled or denied
discovery leaves the local library usable. Catalog/provider caches can be updated
by those existing server services; reading state and job queues are not used.

Each result explains whether it shares specific metadata or is recommended by a
named catalog. Source links are rebuilt from validated provider IDs. Closest can
show both evidence types. Unexpected requires a specific shared topic, known
genres on both books, and no shared author, series or genre; a provider-only
recommendation never qualifies. Sparse external metadata can leave Unexpected
empty. No relation is inferred from a book title or generated without evidence.

External records have provider-qualified IDs and a catalog-record label. Their
ownership is unverified when found through metadata search. Similar titles are
not merged into local editions, and progress is never transferred between them.
**In my library** filters local records. **Saved in this map** filters saved
recommendations in the loaded neighborhood, not the complete Discover Saved list.
A recommendation carrying the server's work key can be saved explicitly through
`PUT /discover/saved`; this changes only Discover's Saved list. Searches and map
navigation never call that write route. Other external seeds can be viewed in
the source catalog. Exploring the map never starts an import or download.

The adapter caps stream consumption at 1 MB and 20 search records, recommendation
responses at 24 records, and keeps at most 180 external records in memory.
External requests time out after 20 seconds. Library queries retain their earlier
bounds. Only the existing source configuration is used; no provider is enabled,
credential created or API key exposed by the client.

The loopback preview demonstrates this interaction using clearly labeled curated
outside-book fixtures. It does not contact the production API or catalog sites.
The native adapter is tested against the reviewed BookOrbit API contracts and
the expanded revision has passed a full native client build. The preparation
helper accepts the exact previous payload hashes as
an upgrade base, while still rejecting unknown local modifications.

### KOReader companion

The interactive graph is a website feature. Kindle Fetch 0.10.3 and
`patches/bookorbit-related-books.patch` prepare a simple **Related books** entry
in the BookOrbit 2.7.2 book-detail menu. Prepare a disposable plugin copy with:

```sh
python3 scripts/apply_related_books.py /path/to/bookorbit.koplugin --backup /path/to/new-code-backup
```

It uses Kindle Fetch's existing native BookOrbit sign-in, not the KOReader sync
key. After confirming an external lookup, the reader gets up to 24 catalog
recommendations, can inspect the reason/source, then choose **Find to import**.
That passes the selected title into the existing search/import/open flow. The
existing callback still links the confirmed import to its retained local copy.
A catalog recommendation may describe an audiobook; selecting an ebook and
checking availability remain part of the search step.

Catalog-only discovery makes only GET requests; AI analysis uses the explicit POST endpoint described below. It neither refreshes login tokens nor invokes
queue retry/kick, sync, annotation or reading-progress endpoints. Expired access
is reported to the existing account UI. The menu is hidden unless the companion
bridge is loaded and the detail page is online. The guarded patch changes only
the detail-menu code and backs it up before writing. It is not installed on the
physical device, and e-ink layout/touch behavior remain unverified.

### AI analysis

**Analyze connections with AI** now calls a reader-facing backend feature rather
than an admin test route. It uses BookOrbit's existing `AiClient`, configured Fast
slot, server-held provider connection, global/feature spending controls and usage
ledger. The new `library-map` feature is off by default and has the standard
per-reader caps. Its settings UI explains the metadata disclosure before an
administrator enables it. No model key reaches the browser or e-reader.

The server loads the seed from an authorized library detail with read-aloud sync
deferred, or a verified record from an enabled external catalog. It can include
up to 12 explicitly requested local candidate IDs, filtered through the normal
permission/content rules, and at most 20 candidates overall. Only title, author,
subjects, series and up to 1,000 characters of catalog description go to the
model. Reading percentages, personal notes, highlights, pairing, account details
and book contents are excluded. Catalog text is untrusted data in the prompt.

The model returns structured Closest/Unexpected connections and may propose up
to four additional title/author pairs. It cannot supply book objects, URLs or
documented-influence claims. Existing candidates are resolved only from the
server's verified list. Proposed titles must match both title and author in an
enabled catalog; only two verification searches run at once. Searches have a
20-second deadline and bounded results. Unverified, duplicate or generic-only
suggestions are omitted. Every accepted semantic reason remains an **AI
interpretation**, even after a catalog verifies the book's identity. The interface
shows whether the model had catalog metadata/descriptions or relied on model
knowledge; this is not a calibrated confidence score or proof of the relation.

The endpoint requires a signed-in session with Discover permission and explicit
`consent: true`. API keys are blocked. One analysis per reader can run at a time;
the HTTP route is limited to six requests per minute. Each analysis uses at most
3,500 requested output tokens and is cancelled on disconnect or a 90-second
deadline. Model transport retries and JSON repair follow the existing `AiClient`
budget/ledger rules. Reader limits are checked before sending. Errors report
safe codes, not provider secrets. Successful responses are cached in memory for
20 minutes, at most 100 entries, separated by reader, principal scope, current
metadata, filters and model. Access and feature settings are rechecked before a
cached response is returned. No background job or lifecycle outbox is created. Library Map sets the internal
`preserveJobState` option on the shared AI client. That uses interactive pacing,
skips provider/slot health writes and quota recovery events, and counts existing
budget reservations without cleaning them up. A successful analysis therefore
cannot clear a pause and wake parked work. Other callers retain their existing
behavior. The guarded `bookorbit-ai-interactive-isolation.patch` records these
small shared-client changes, with actual adapter/JSON-validator regression tests
covering both isolated and legacy recovery behavior.

API contract:

- `GET /api/v1/library-map/status`: readiness and a non-secret setup reason.
- `GET /api/v1/library-map/latest`: the reader's latest saved successful analysis,
  or `null`. Opening Library Map restores this automatically without inference
  or external catalog requests. Access, content filters, feature settings and
  enabled catalog sources are checked again; inaccessible books are omitted.
- `POST /api/v1/library-map/analysis`: exactly one seed, either `bookId` or
  `source` plus `providerId`; optional `candidateIds` (at most 12); required
  `consent: true`. DTO validation rejects extra fields, including reading state.
- Response: verified focus, up to 12 connections with book metadata, mode,
  theme, reason, provenance and basis; rejected count, model, cache flag and
  prompt version. Normal AI usage is written to BookOrbit's existing ledger.

The latest successful result is also saved across server restarts in a private,
atomic JSON file under `storage.appDataPath/library-map-analysis`. Each file is
scoped to the reader and current authorization scope, with mode `0600` inside a
`0700` directory. Only normalized catalog metadata and connection explanations
are retained; reading positions, highlights, annotations and book files are
excluded. This saved snapshot is separate from the 20-minute inference cache.
Selecting a different seed still opens that book instead of restoring another
seed. A new analysis replaces the reader's previous snapshot.

Clicking a suggested book in the graph, list or search results makes it the new
center and automatically requests that book's AI connections. Verified external
catalog books work without adding them to the library. The new center stays
visible while analysis runs; catalog recommendations are skipped on this path
so they do not delay AI analysis. The interface explains the metadata disclosure
and allowance usage before selection. Back and opening the route do not trigger
inference. Returning to an analyzed book during the visit reuses its results.
Moving on cancels the old request and ignores stale replies; failures leave the
selected center visible with the normal explicit analysis button for retry.
No recursive analysis of returned suggestions or automatic downloads occur.
The navigation change (`014a842`) passes all 27 frontend tests and the guarded
source integration checks. Production activation remains pending: remote desktop
access stalled during isolated build preparation. The running website was not
switched, and no backend restart or reading-state write was attempted.

Each suggested book, the focus card and book details offer a Goodreads action.
Verified Goodreads records open directly with **View on Goodreads**. Books with
no verified Goodreads ID use **Find on Goodreads**, an encoded title/author
search; the interface does not invent a Goodreads record or claim the search is
verified.

For an installation already running the reviewed AI release, use
`apply_library_map_ai.py --payload-only --apply --backup /path/to/new-backup`
against an isolated copy of its source. This guarded upgrade changes only the
Library Map payloads and shared map types, refusing unknown local edits and
preserving native framework customizations. Build and verify before activation.

The saved-analysis update (`810bbb1`) is deployed to the production Mac mini.
A fresh consistent settings/database backup preceded activation, and the full
native backend and website builds passed. All 57 protected table snapshots
matched across activation. Live verification returned nine Goodreads-backed
suggestions in 33.96 seconds; two saved-result reads and automatic rendering
through the actual frontend adapter/widget caused no additional model calls.
All 38 reading/job table snapshots, configuration and the served reader plugin
remained unchanged. After verification, 55 other protected tables still matched;
the sign-in checks created normal authentication/session activity. Private
snapshots have the verified `0700` directory and `0600` file permissions.

Prepare frontend source first, then the backend/shared-type integration in a
clean, pinned disposable checkout, each with a new external source backup:

```sh
python3 scripts/apply_library_map.py /path/to/source --apply --backup /path/to/frontend-code-backup
python3 scripts/apply_library_map_ai.py /path/to/source --apply --backup /path/to/ai-code-backup
```

These helpers prepare source only. The AI feature requires a backend/shared-type
build as well as the website build. The existing frontend-only activation helper
must not be mistaken for AI backend activation. Production deployment still
needs a reviewed build, a fresh consistent backup, and a controlled service
transition that preserves parked jobs. The native installation has now completed
the shared package, full server and website builds, followed by a controlled
BookOrbit restart. There is no database migration.

The native deployment uses the existing local Ollama model, `gemma4:12b`, through
its OpenAI-compatible endpoint. A local connection without a provider key does
not require an encryption key; remote credentials still require the existing
encrypted secret store. Only Library Map is enabled among the AI features.
ReadPrelude's website panel and backend integration were removed at the owner's
request, and its API and worker startup entries were disabled after backing up
its database and configuration. Library Map talks directly to Ollama.

Readiness requires both an enabled discovery source and its corresponding
metadata provider. Turning on discovery alone is insufficient when the selected
site is disabled in metadata preferences. The deployment aligns discovery with
the already configured Goodreads metadata provider. Reader-level discovery
acknowledgements are not changed by deployment or an analysis request.

The fresh private backup includes a consistent PostgreSQL dump, settings and
custom code. The activation check compared 57 protected tables, covering reading
state, annotations, queues, profiles, users, pairings and active login sessions.
Expired/revoked login-session history is subject to BookOrbit's normal cleanup;
the active-session check excludes those rows. The served reader plugin remained
unchanged. Private backups and deployment evidence stay outside Git.

Live verification completed against `gemma4:12b`: an uncached seeded analysis
returned eight catalog-verified external connections, four Closest and four
Unexpected, in 38.6 seconds. Repeating the same request returned the cached result
without another inference. The ledger recorded the successful request. An earlier
run with reasoning effort `low` exceeded the time limit; selecting `none` for the
local Fast slot resolved that timeout. This is a deployment setting, not a change
to the model or to the other disabled AI features.

All 38 reading/job table fingerprints matched both the fresh pre-deployment
snapshot and the post-analysis snapshot. The final broader comparison found only
the expected test sign-in sessions and the user's `last_login_at` and
`last_authenticated_at` timestamps; every other user field matched the database
backup. Queues, annotations, reader pairing and the served plugin stayed
unchanged. ReadPrelude's listener and startup entries were confirmed absent.

Refresh BookOrbit, open **Library Map**, select a book and choose **Analyze
connections with AI**. For outside-library title searches, first select
**Explore beyond my library**, then use **Search catalogs**. Initial analysis can
take tens of seconds on the local model. The physical e-reader update remains
deferred.

The pending KOReader companion exposes **Analyze connections with AI** through
the same backend endpoint, with an explicit metadata/usage confirmation. It shows
a text list with reasons and modes. Owned records offer **View in BookOrbit**;
external records offer **Find to import** through the existing confirmed import
flow. It does not retry uploads or rotate login sessions as part of analysis.
Physical e-reader rendering is still untested and the companion is not installed.

The loopback preview's **Try AI analysis sample** demonstrates the interface
using clearly labeled deterministic responses for Frankenstein and Walden. It
never claims to call a live model. The native adapter calls the real server
endpoint. Automated tests exercise the real Nest controller, permission/key
policies, DTO validation, service orchestration with a stubbed configured model,
verification, caching, spending failures and cancellation. The full native
backend and website builds also pass. Live inference verification is separate
from the deterministic preview and automated model stubs.

Reproduce backend integration tests without a production database:

```sh
npm ci --ignore-scripts --prefix library-map/test-harness
python3 scripts/test_library_map_ai.py --source /path/to/clean-pinned-upstream
```

The harness copies only reviewed upstream source trees into a disposable folder,
applies the guarded integration, runs tests, and uses the pinned server's actual
Prettier/ESLint rules. GitHub CI fetches the pinned source and runs the same check.
