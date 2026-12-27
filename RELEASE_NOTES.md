# BookOrbit 3.13.0: reader search repair

Current documentation for `main` at `1fc3f77`. This update explains existing behavior; it does not change plugin code, release assets or version numbers.

The optional Kindle Fetch search/import bridge has been restored for the bundled KOReader plugin 2.6.1. The guarded helper validates both source files and advertises **2.6.2-local-kindlefetch**, allowing the existing reader updater to detect the repair.

After the server administrator applies `scripts/apply_reader_search.py` to the deployed plugin source, open **BookOrbit → Settings → About & updates → Check for update → Update now → Restart now** on the reader. With Kindle Fetch 0.10.0+ enabled, enter a query in BookOrbit Search to see **Search Z-Library**.

This is a local maintenance version, not a new upstream BookOrbit release. An upstream 2.6.2 has the same numeric version, so review it manually. Later upstream updates can overwrite the bridge; revalidate the patch before upgrading. Use the server updater for this customized BookOrbit plugin rather than replacing it with a stock marketplace copy.

Compatibility tests, the public credential scan and deployment-kit checks passed. The authenticated live update check returned 401 with saved test credentials; physical-device update and live provider search remain unverified. No credentials or personal library content are included.

See [README](README.md) for setup and the existing changelog, where available, for historical changes. Original author credits and licenses remain applicable.
