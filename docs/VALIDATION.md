# Validation status

## Previously exercised on the original Apple Silicon installation

- Native BookOrbit, Audiobookshelf, BookBridge and PostgreSQL startup.
- Account setup and BookBridge service connection checks.
- Shared library import of an EPUB and a completed chaptered M4B.
- Local full-book generation experiment: about 3 hours 4 minutes of audio produced in about 2 hours 33 minutes, including configured idle intervals and checks; peak MLX memory about 14.2 GB. An optional generalized Mac studio worker and BookOrbit patch are now bundled. These measurements are specific to the originating installation.
- BookBridge pairing of an Audiobookshelf audiobook with a BookOrbit EPUB, transcription/alignment, and active mapping.
- Real listening progress transferred into BookOrbit and a retrievable KoSync text locator; KoSync login verified locally and over Tailscale.
- Prologue connection/playback reported working by the user. A full phone-to-reader-to-phone test has not yet been observed.
- Audiobookshelf test audio session, partial-content seek/download responses and progress requests.
- Native backup generation and launchd maintenance registration.

These observations describe the originating installation. They do not establish a successful clean install on every Mac or full phone/device compatibility.

## Release checks

`python3 scripts/check_public_tree.py` checks tracked paths, disallowed runtime files and common credential patterns without printing secret values.

`python3 scripts/validate.py` parses Python, checks shell syntax and relative documentation links, verifies pinned revision shapes, and exercises Linux configuration generation in a temporary directory. It verifies secret uniqueness, restrictive permissions and refusal to overwrite existing configuration. It does not start servers or alter an installed library.

CI also runs `docker compose config --quiet` with generated disposable settings. No images or databases are started by this check.

## Still required

- Clean install and full restore on a separate Mac.
- Linux container startup, permissions, TLS, DNS, library discovery and restore on a real host.
- iPhone/Android background playback, offline downloads and network reconnection.
- Reader-device round-trip progress accuracy, including before/after narrator commentary and music. Server-side alignment alone does not establish exact device handoff.
- Android e-reader EPUB handwriting positioning across page turns and reopen.
- Handwriting server synchronization/export and Kokoro playback: not yet implemented.

Moving Linux image tags and upstream plugin versions may change behavior. Pin and record tested versions before relying on a production deployment.

## BookOrbit audiobook studio integration

Validated on the originating Apple Silicon Mac:

- Seven targeted server tests cover book access, linked-edition access, creation permission, existing-audio reuse, unsupported formats and invalid links.
- Two frontend composable tests cover navigation to the linked audio edition and visible error handling for a busy studio.
- Five CPU-only worker tests cover EPUB extraction, missing configuration, interrupted jobs, live progress, background-process locking, publication and repeat-start idempotency.
- Server/client typechecks, production builds and full server/client ESLint checks passed.
- A real original 41-word EPUB was created through the BookOrbit UI with the configured narrator. Generation, transcription, mastering and publication completed in approximately 44.5 seconds, producing a 22.9-second M4B with a chapter marker. Peak MLX memory was 9.38 GB; both passages had zero ASR flags. This small sample is not a long-book quality guarantee.
- Audiobookshelf detected the newly published test recording in the shared watched library.
- The completed preview played in the browser. The existing-audio action opened BookOrbit's audiobook player for the explicitly linked edition.
- Live HTTP checks confirmed authentication enforcement, byte-range streaming, invalid-range rejection, no regeneration when existing audio is linked, and rejection of an ebook-only link target.

Not established by these checks: an e-reader/Prologue round trip, fresh-machine dependency installation, Linux synthesis, arbitrary EPUB layout fidelity, or flawless narration of full books. The Linux prebuilt image does not include the optional studio patch.

## Kindle Fetch automatic reader uploads — October 20, 2026

User-confirmed on the originating **Viwoods AiPaper Mini** with **Kindle Fetch 0.9.0** and the existing BookOrbit installation:

- A manual upload of an existing reader book succeeded.
- After applying the [documented Tailscale setup](PLUGINS.md#tailscale-settings-confirmed-on-the-original-reader), a newly downloaded book appeared automatically in BookOrbit without a manual Send action or VPN toggle.
- Tailscale stayed connected; the reader used no exit node, Tailscale DNS was disabled, and Kindle Fetch encrypted DNS stayed enabled. The saved server URL used a numeric tailnet address.
- Before the live test, all 52 installed plugin package files were read back through OpenMTP and matched the source package byte for byte.
- The [plugin repository](https://github.com/seshakiran/kindlefetch.koplugin) passed Lua 5.1 and 5.4 CI checks. Its mocked regressions cover native sessions, multipart streaming, queue persistence, duplicate suppression, and failure handling. A separate local LuaSocket wire test exercised login, token refresh and multipart bytes against a test server.

The live success was reported by the user; automated tests did not operate the physical reader. This does not establish every network/VPN combination, a fresh device install, metadata-processing completion, resumable transfers, or all recovery scenarios. No BookOrbit server code change was required for this file-upload workflow. It is separate from the reading/audio progress round trip still listed above.

## BookOrbit reader dashboard search integration

The optional BookOrbit reader **1.5.5** patch is tested against the exact catalog file from the pinned upstream revision. Automated checks exercise the actual patched search-dialog function with reader-widget mocks: library search and scope/recent behavior remain intact, the new Z-Library action hands off the entered query, blank queries do nothing, missing/failed handoffs show a controlled message, and the catalog is retained underneath. Patch application is hash-guarded, idempotent, and refuses unknown local modifications. Kindle Fetch 0.9.1 adds its own regression for query normalization and handoff ownership/teardown.

Kindle Fetch 0.9.1 and the BookOrbit 1.5.5 catalog patch were installed on the originating Viwoods reader through OpenMTP. All 54 deployed files were read back and matched the reviewed payload byte for byte. These automated tests and readback checks do not operate the physical reader UI. The prior live download → automatic upload confirmation above covers the reused Kindle Fetch path; the later 0.10.0 user-confirmed dashboard test is recorded below.

## BookOrbit import-before-open update (Kindle Fetch 0.10.0)

New automated coverage verifies explicit BookOrbit context, completion only after a persisted upload confirmation, retained source identity, reuse of pending/completed and compatible legacy jobs, no opening of uncertain jobs, server-destination validation, imports with standalone auto-upload off, prompt-free transfers without a duplicate automatic enqueue, and concurrent-download rejection. The actual patched BookOrbit callback is exercised with widget/API mocks: it persists the confirmed book/file/local-path association before opening, uses no second file-transfer call, handles missing local files, and avoids stealing focus after the catalog closes. Both original-catalog application and previous-patch upgrade are hash-checked and tested for idempotency.

Kindle Fetch 0.10.0 and the companion BookOrbit catalog patch were installed on the originating Viwoods through OpenMTP. All 55 payload files were copied back and matched the reviewed source byte for byte. Both repositories passed their GitHub checks. On **October 20, 2026**, the user confirmed the restarted reader flow: **“Uploads and opens; no second prompt.”** This verifies the BookOrbit dashboard import and subsequent opening without another download prompt on the originating setup. The result is user-reported; automated tests did not operate the physical reader. It does not establish fresh-device compatibility, every network setup, long transfers, or all interrupted-upload recovery paths. Standalone Kindle Fetch retains its existing auto-upload setting.


## Reader plugin 2.0.0 compatibility — October 25, 2026

The Z-Library import integration was ported to the native text-entry panel in BookOrbit **v3.5.0 / reader plugin 2.0.0**, revision `c59dd0118fd0d5d0ecbd716d1d7fde2c97f8e2ea`. The patch only changes `bookorbit_catalog.lua`. Tests cover library/scoped/recent search, clear-recents retaining the import action, context and query forwarding, capability checks and controlled handoff failures, persistent local file linking before opening, and closed/missing-file handling. Both supported catalog versions pass hash-guarded application, idempotency and modified-source rejection checks. All candidate reader Lua files pass syntax checks.

The automated checks above use syntax validation and mocked integration tests. The separate user-confirmed physical-reader result below covers the SimpleUI and plugin 2.0.0 combination. The October 20 report remains the earlier plugin 1.5.5 result. Server deployment revisions in `native/versions.json` are unchanged.

SimpleUI **3.0.0** and the complete patched BookOrbit **2.0.0** plugin were installed on the originating Viwoods through OpenMTP. All **385 application files** were read back and matched the prepared payload byte for byte (Finder `.DS_Store` metadata excluded). The previous reader settings and BookOrbit 1.5.5 folder were backed up privately. The saved diagnostics identified KOReader `v2026.07.2-206-g322551a_2026-09-28_android`, which meets SimpleUI's minimum requirement. After a full KOReader restart, the user confirmed **“Both SimpleUI and import work.”** The requested test covered the SimpleUI welcome/home screen and BookOrbit → Search → Search Z-Library → Import into BookOrbit, including upload, open, and reopening without another download prompt. This is user-confirmed success on the originating device; it does not establish every device, network, long-transfer, or interrupted-upload recovery scenario.


## BookOrbit 3.13.0 reader search repair

The 2.6.1 reader catalog again supports the optional Kindle Fetch search/import bridge. The local build advertises 2.6.2-local-kindlefetch so an installed 2.6.1 reader detects an update. The guarded helper checks both source files and refuses unknown local changes before writing. Automated checks cover clean application, repeat application, the already-restored catalog with its old version, and modified-main rejection. Existing callback checks cover library/scoped/recent search, capability detection, error handling, and linking the imported local copy before opening.

Lua 5.1 syntax and the actual updater's version comparison were checked locally. The generated archive was read back and verified against the repaired files. The saved credentials used for a live authenticated update check returned HTTP 401; no account credentials were changed. This does not establish physical-device installation or live Z-Library search. Those checks remain pending.

## Library Map review preview

The standalone graph was exercised in the browser for Closest, Unexpected and
book recentering. Pure Node tests cover relationship evidence, bounds, private
field removal, adapter contracts and preview HTTP restrictions. Python tests
cover source backups, refusal of unknown source, symlink refusal, rollback and
real pinned-source application/idempotency in a disposable directory. The Vue
wrapper passed an isolated `vue-tsc` check with the actual Vue/Router packages
and a typed stub matching the reviewed BookOrbit API helper. This is not a full
BookOrbit production build or live authenticated end-to-end result. No device or
production reading state was changed. See [Library Map](LIBRARY_MAP.md).

### Native Library Map deployment, January 1, 2027

Feature revision `64059fbb15c1002757253a2a1f43596afd2f7b7f` passed the full installed
client type check, targeted ESLint and Vite production build in a separate release
directory. The real authenticated catalog adapter passed its search/load/graph
checks. The native database and settings archive plus old website assets were
backed up before activation. The static-directory symlink was switched without
restarting the backend. All 38 reading/job table row fingerprints matched before
and after the catalog test and activation, and again in final verification.
Backend PID, backend distribution, served KOReader plugin and private configuration
hashes were preserved. No migration or sync/job endpoint was invoked. The deployed
map asset matched its build hash and contained both connection modes. A browser
on another Mac reached the production sign-in page; a signed-in production UI
session was not tested. Existing standalone browser checks remain the interaction
verification. Deployment guard tests also cover automatic website rollback on a
reading-state mismatch without editing reading data. Private addresses, account
data, book contents and backup paths are excluded from this public record.


Expanded Library Map preview: 16 Node tests pass, including opt-in sources,
external seed contracts, explicit Saved writes, permission denial, source-link
validation, generic-edge suppression and loopback HTTP restrictions. Seven
source/deployment integration tests pass. The Vue wrapper passes an isolated
strict type check using API/permission type stubs; this is not a complete native
client build. The related reader patch passes Lua syntax, backup/idempotency and
an unchanged-state sentinel check in a disposable copy. Kindle Fetch's full Lua
checks and package build pass. No live external provider lookup, physical e-reader
UI test, production activation, sync or parked-job replay was performed.


AI analysis implementation supersedes the earlier unimplemented-stage note.
The Nest integration harness passes 15 tests covering HTTP validation, permission
and API-key policies, model orchestration, title/author verification, metadata
minimization, per-reader limits, safe provider errors, cache separation,
cancellation and concurrency. It also checks guarded source preparation,
backups/idempotency, unknown-edit refusal, and the pinned server's formatting and
ESLint rules. The configured model is stubbed in tests; no live provider request
or full production backend build has been performed. The standalone AI response
sample is explicitly labeled. Reader AI calls and owned-book routing are covered
by the Kindle Fetch regression suite; physical e-ink UI remains unverified.

Shared-client job isolation is also tested through the actual AI provider adapter
and JSON validator, with HTTP responses supplied by a test double: isolated
success retains quota/slot pauses, isolated authentication failure does not mark
the shared connection failing, isolated quota refusal does not record a shared
pause, and ordinary callers retain prior recovery behavior. These tests write
only fake usage rows and make no external network calls.
