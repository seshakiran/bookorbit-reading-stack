# Changelog

<!-- plugin-release-b2e56d301d995fd18c02 -->
## BookOrbit 3.14.0

BookOrbit 3.14.0 brings a new KOReader home screen. The native Mac build keeps Audiobook Studio, the catalog query fix and the optional Kindle Fetch search and import action. Its reader reports **2.7.0-local-kindlefetch**.

Open **BookOrbit → Settings → About & updates → Check for update** in KOReader. Install the offered update, restart and open Search. Kindle Fetch must expose its import integration for the extra search row to appear. Keep the existing settings and pairing.

For a fresh Mac setup, the installer pins the upstream revision and applies the reviewed integration patch before building. For an existing installation, back up the database, configuration and the complete customized checkout. Stage a fresh 3.14.0 checkout, apply the stack patch with `scripts/apply_studio.py`, then layer any private integrations and test before migrating. Keep the old checkout and a matching database snapshot for rollback. The standalone `scripts/apply_reader_search.py` also supports a clean upstream 2.7.0 reader.

Optional reader plugins include [Page turn like paper](https://github.com/athrvk/pageturn.koplugin/releases/tag/v0.4.0), [Segmented page turns](https://github.com/Termynat0r/segmentedpageturn.koplugin/releases/tag/v1.2.0) for HWTCON displays and [Substack App](https://github.com/amanattar/substack-kindle/releases/tag/v0.3.0-alpha.5) for Kindle. Test one page effect at a time. Substack App can share credentials with the earlier reader plugin.

[Release details](RELEASE_NOTES.md)
<!-- /plugin-release-b2e56d301d995fd18c02 -->

<!-- plugin-release-074532d11e74d38d3b2e -->
## BookOrbit 3.13.0

The optional Kindle Fetch bridge restores search and import in the bundled reader plugin. The patched reader reports 2.6.2-local-kindlefetch so the updater can detect it.

[Release details](RELEASE_NOTES.md)
<!-- /plugin-release-074532d11e74d38d3b2e -->
