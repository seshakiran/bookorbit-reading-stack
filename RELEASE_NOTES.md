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
