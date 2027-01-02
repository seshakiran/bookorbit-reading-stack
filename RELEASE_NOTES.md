# BookOrbit reader 2.7.1-kindlefetch

## AI Library Map analysis: native deployment

- Add a reader-scoped AI endpoint using BookOrbit's configured Fast slot, existing budgets/ledger and per-reader limits.
- Analyze verified candidates, verify additional proposed titles, and label semantic reasons as AI interpretations in Closest/Unexpected views.
- Exclude progress, annotations, pairing and book contents from model input; require explicit consent and normal permissions.
- Add source guards, Nest HTTP/service tests and repeatable CI checks. Prepare matching KOReader AI list support.
- Back up native data/settings and customized code, build the complete server and website, and activate through a controlled BookOrbit restart. All 57 activation preservation checks passed, including reading records, annotations, profiles, queues and active sessions.
- Connect directly to the existing local Ollama model. Remove the ReadPrelude integration and disable its API/worker startup entries after a separate backup. Keep its stored data recoverable.
- Leave the disconnected e-reader and parked jobs untouched. See the live verification notes in [Library Map](docs/LIBRARY_MAP.md).


## Expanded Library Map website

- Add opt-in external title/author search through configured BookOrbit catalogs, external seed navigation, explained recommendations and explicit Discover saving.
- Remove generic-only graph connections and the native alphabetical default seed.
- Keep catalog recommendations separate from specific metadata matches; AI analysis is now implemented as a separate backend feature; see the current AI implementation notes.
- Prepare a guarded KOReader Related books companion patch for Kindle Fetch 0.10.3.
- Deploy the expanded website while retaining rollback code/assets and preserving the physical e-reader.


## Library Map (optional frontend)

- Add an original, bounded book/author/topic graph with Closest and Unexpected views, search, status filters and an accessible list alternative.
- Include a read-only native website adapter and hash-guarded source integration helper, plus tests and an isolated demo preview.
- Deploy the original native frontend through an atomic static-link switch after a private database/assets backup, full client type check, targeted lint and production build. All 38 reading/job table fingerprints, backend PID, reader code and configuration stayed unchanged. No backend restart, migration, reader installation or job replay. See [Library Map](docs/LIBRARY_MAP.md).

The shorter version label fits the server’s 20-character sync limit. Home combines local reading days with account history, including days waiting for upload. A gap still breaks a streak.

Use **BookOrbit → Settings → About & updates → Check for update**, install and restart. On a connected reader, use **This book → Sync now** and check Home. Keep Reading Statistics enabled. Auto-sync can retry queued activity after reconnection.

For paired editions, Home resumes the most recently opened verified local copy. Book details prefer the specific edition and can fall back to its linked copy. The two files keep separate positions, highlights and bookmarks. To review older annotations, open that file in History. Never copy a sidecar over the other edition.

The optional reader-local settings/bookorbit_editions.json contains an array of pairs. Each pair is an array of objects with numeric id, exact catalog title, absolute device path and hashes (an array of KOReader fingerprints for confirmed versions of that edition). Keep this file and all sidecars outside Git. Back them up before changing a pairing. Remove a pair with KOReader closed to unlink it.

---

# BookOrbit 3.14.0 and KOReader 2.7.0

BookOrbit 3.14.0 brings a new KOReader home screen. The native Mac build keeps Audiobook Studio, the catalog query fix and the optional Kindle Fetch search and import action. Its reader reports **2.7.0-local-kindlefetch**.

Open **BookOrbit → Settings → About & updates → Check for update** in KOReader. Install the offered update, restart and open Search. Kindle Fetch must expose its import integration for the extra search row to appear. Keep the existing settings and pairing.

For a fresh Mac setup, the installer pins the upstream revision and applies the reviewed integration patch before building. For an existing installation, back up the database, configuration and the complete customized checkout. Stage a fresh 3.14.0 checkout, apply the stack patch with `scripts/apply_studio.py`, then layer any private integrations and test before migrating. Keep the old checkout and a matching database snapshot for rollback. The standalone `scripts/apply_reader_search.py` also supports a clean upstream 2.7.0 reader.

Optional reader plugins include [Page turn like paper](https://github.com/athrvk/pageturn.koplugin/releases/tag/v0.4.0), [Segmented page turns](https://github.com/Termynat0r/segmentedpageturn.koplugin/releases/tag/v1.2.0) for HWTCON displays and [Substack App](https://github.com/amanattar/substack-kindle/releases/tag/v0.3.0-alpha.5) for Kindle. Test one page effect at a time. Substack App can share credentials with the earlier reader plugin.

---

# BookOrbit 3.13.0: reader search repair

Current documentation for `main` at `1fc3f77`. This update explains existing behavior; it does not change plugin code, release assets or version numbers.

The optional Kindle Fetch search/import bridge has been restored for the bundled KOReader plugin 2.6.1. The guarded helper validates both source files and advertises **2.6.2-local-kindlefetch**, allowing the existing reader updater to detect the repair.

After the server administrator applies `scripts/apply_reader_search.py` to the deployed plugin source, open **BookOrbit → Settings → About & updates → Check for update → Update now → Restart now** on the reader. With Kindle Fetch 0.10.0+ enabled, enter a query in BookOrbit Search to see **Search Z-Library**.

This is a local maintenance version, not a new upstream BookOrbit release. An upstream 2.6.2 has the same numeric version, so review it manually. Later upstream updates can overwrite the bridge; revalidate the patch before upgrading. Use the server updater for this customized BookOrbit plugin rather than replacing it with a stock marketplace copy.

Compatibility tests, the public credential scan and deployment-kit checks passed. The authenticated live update check returned 401 with saved test credentials; physical-device update and live provider search remain unverified. No credentials or personal library content are included.

See [README](README.md) for setup and the existing changelog, where available, for historical changes. Original author credits and licenses remain applicable.
