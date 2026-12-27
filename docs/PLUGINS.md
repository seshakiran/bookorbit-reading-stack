# KOReader, handwriting & fonts

Install plugins on the e-reader. A server installation does not install them on your device. Use official upstream releases and check their current version requirements.

## Choose by purpose

| Component | Purpose | Required for |
|---|---|---|
| [KOReader](https://github.com/koreader/koreader/releases) | Reader application | These reader plugins |
| [Kindle Fetch](https://github.com/seshakiran/kindlefetch.koplugin) | Z-Library search, local downloads and automatic BookOrbit uploads | Optional reader-to-library acquisition |
| [BookOrbit companion](https://github.com/bookorbit/bookorbit/tree/main/koreader-plugin) | Library access, progress and text annotation sync | BookOrbit integration |
| [Stylus Annotations](https://github.com/kerivin/stylus-annotations.koplugin/releases) | Ink over EPUB/PDF pages | EPUB handwriting |
| [Ink Away](https://github.com/EmirErtorer/ink-away.koplugin) | Notebook/PDF drawing and export | Optional PDF workflow |

Neither handwriting plugin is required just to read. KOReader is available on Android and supported e-readers, not iOS.

## BookOrbit connection

From your own BookOrbit installation, configure the KOReader integration and download its personalized plugin package. Use a server address reachable by the reader, not `localhost`. Extract `bookorbit.koplugin` into KOReader's plugins folder and restart. Open a book, tap the top-center, choose the crossed-tools tab, then BookOrbit. Follow the [upstream setup guide](https://github.com/bookorbit/bookorbit/tree/main/koreader-plugin).

Personalized packages can contain login credentials: never put them in Git, a shared release, or an issue attachment. For a two-device test, download the same book through the integration, sync after reading, and compare the paragraph on the other device rather than page numbers.

## Kindle Fetch → automatic BookOrbit uploads

[Kindle Fetch](https://github.com/seshakiran/kindlefetch.koplugin) **0.9.0** searches Z-Library, downloads a selected book to the reader, and can then upload the completed local file automatically into a chosen BookOrbit library. The original stays on the reader. Install it separately using its [installation guide](https://github.com/seshakiran/kindlefetch.koplugin#install); this deployment kit does not bundle a personalized plugin or books.

On the reader, open **Kindle Fetch → Settings → BookOrbit uploads**. Sign in with the **BookOrbit website username and password**, choose a destination book library, and leave **Upload after download: On**. The server address is filled from the installed BookOrbit companion when available. Its sync username/key are separate credentials and do not authorize file uploads. **Send an existing book** handles files already on the reader.

### Tailscale settings confirmed on the original reader

The user confirmed a new download appeared automatically in BookOrbit on **October 20, 2026**, using a **Viwoods AiPaper Mini** with:

- Tailscale connected on the reader and server throughout the download/upload.
- Reader **Exit node: None**.
- Reader **Use Tailscale DNS: Off**, where available.
- Kindle Fetch **Encrypted DNS: On**.
- A signed-in BookOrbit upload account, selected library, and automatic uploads enabled.

Before this adjustment, Z-Library worked with Tailscale off while BookOrbit needed it on. After the adjustment, the user reported the complete flow working without toggling the VPN or manually sending the book. Keep KOReader included in Tailscale: excluding the application also excludes the BookOrbit client running inside it. The tested BookOrbit URL used a numeric tailnet address; if you use a hostname, verify resolution before disabling Tailscale DNS. See Tailscale's [exit nodes](https://tailscale.com/docs/features/exit-nodes), [DNS preferences](https://tailscale.com/docs/features/client/manage-preferences), and [Android split tunneling](https://tailscale.com/docs/features/client/android-app-split-tunneling).

This is the confirmed setup for the original installation, not a universal network requirement. The plugin does not control the VPN. If BookOrbit is unreachable, local downloads remain usable. Safe preflight failures retry up to three times; restore connectivity and choose **Retry waiting/failed uploads** afterward. Interrupted file uploads require checking the website before an explicit retry because the server may already have received them.

Sessions and the upload queue live in the reader's private `kindlefetch_bookorbit.json` settings file. Never publish it. Native upload sessions refresh without storing the password. The server's confirmed book ID marks a file as sent; asynchronous metadata work may still be running. See the plugin's [integration notes](https://github.com/seshakiran/kindlefetch.koplugin/blob/main/docs/BOOKORBIT_ROADMAP.md) and this stack's [validation status](VALIDATION.md).

## Search Z-Library from the BookOrbit dashboard

The optional reader patch adds **Search Z-Library** beside **Search library** and its recent searches. It requires **Kindle Fetch 0.10.0+** and one of the reviewed reader catalogs below. The reader plugin and server have separate versions.

| Reader plugin | Reviewed source | Search UI |
|---|---|---|
| **2.0.0** | BookOrbit **v3.5.0**, revision `c59dd0118fd0d5d0ecbd716d1d7fde2c97f8e2ea` | Native search panel; type a query to reveal Search library and Search Z-Library |
| **2.6.1 → 2.6.2-local-kindlefetch** | BookOrbit **v3.13.0**, revision `c79c0a58346e229905ce894886e9cfe1333302fc` | Restores search and advertises a local update to existing 2.6.1 readers |
| **1.5.5** | Revision pinned in `native/versions.json` | Original search dialog; the previous search-only patch can also be upgraded |

1. Install/update [Kindle Fetch](https://github.com/seshakiran/kindlefetch.koplugin#install).
2. Copy `bookorbit.koplugin` to the computer and keep a backup. From this deployment repository:

   ```sh
   python3 scripts/apply_reader_search.py /path/to/bookorbit.koplugin
   ```

3. When upgrading the plugin version, install the **complete new `bookorbit.koplugin` folder** with the patched catalog: 2.0.0 needs new modules that 1.5.5 does not contain. For an already matching version, only the patched catalog needs replacing. Preserve the existing private settings and keep a rollback copy. Fully restart KOReader. The helper accepts the reviewed source hashes and previous 1.5.5 search-only patch; other modifications are refused.
4. In **BookOrbit → Search**, enter a title/author, choose **Search Z-Library**, select a result, and choose **Import into BookOrbit**.

### Import first, then open

The BookOrbit route stages the file on the reader, uploads it to the selected BookOrbit library, waits for the confirmed server book ID, links the local copy to the imported book/file IDs, and opens it. There is no ordinary local-download/folder prompt or Read-before-upload action. Later Open/Continue taps use that linked copy instead of requesting a second download. Selecting the same pending/completed result reuses its job.

The staging file remains in `kindlefetch-imports` in KOReader's data directory for local reading and recovery. Deleting that copy can require a later real download. The server receives a normal authenticated file upload; it does not fetch Z-Library URLs directly. Uncertain or failed jobs are retained for review; no second upload/download is silently attempted. After a restart, revisit a completed result to finish linking/opening if its original callback was interrupted.

Standalone Kindle Fetch keeps its regular local-download route and existing automatic-upload setting. Explicit BookOrbit imports work even if standalone auto-upload is off. The dashboard server and upload destination must match. **Search library** remains the default keyboard action and retains BookOrbit scope filters. The new import action is disabled if a compatible Kindle Fetch handoff is missing. This modifies the KOReader dashboard, not the browser/web search.

The helper verifies exact original/previous-patch hashes for each supported version, is idempotent, and touches no settings or provision files. A future upstream update can replace the catalog; reapply only to supported versions. Applying to the pinned source checkout is also supported; rebuilding server-generated plugin packages is a separate deployment step.

```sh
# Lua 5.1; downloads the two reviewed public catalogs into temporary directories.
python3 scripts/check_reader_search.py
```

The patch follows [BookOrbit's AGPL license](../patches/LICENSE); Kindle Fetch retains its own license. See [validation](VALIDATION.md).

## Android folder layout

Locate the existing KOReader data directory; on many Android installations it is `Internal Storage/koreader`. Storage permissions and installation paths vary. Use the directory that already holds your working plugins.

```text
koreader/
├── plugins/
│   ├── bookorbit.koplugin/main.lua
│   ├── kindlefetch.koplugin/main.lua
│   ├── stylus-annotations.koplugin/main.lua
│   └── ink-away.koplugin/main.lua
└── fonts/
```

Extract downloaded archives. Copy the plugin directory, not the ZIP. Avoid an extra nested directory or a `-main` suffix. Fully exit and restart KOReader. Kindle and Kobo paths differ; consult each plugin's installation instructions.

## EPUB handwriting: Stylus Annotations

Requires KOReader `v2026.07.2-60` or later per the [upstream README](https://github.com/kerivin/stylus-annotations.koplugin). Open a book → tap the top-center → second menu tab → **Stylus annotations**, near Highlights → **Enable drawing**.

Adjust width and color; try Live refresh for immediate ink. Some e-ink configurations display strokes only after lifting the pen. EPUB strokes can shift as text reflows. Keep font, margins, and orientation stable for the initial test; device positioning still needs verification.

The plugin saves `stylus_annotations.lua` in the book's sidecar directory, commonly `Book Title.sdr/` beside the book. KOReader settings can relocate that directory. Back up the sidecar with the book. These strokes are separate from typed notes: the current BookOrbit integration does not upload them. The plugin does not currently offer a passage/PDF export; use a page screenshot for sharing. See [source](https://github.com/kerivin/stylus-annotations.koplugin/blob/main/stylus-annotations.koplugin/main.lua) and the [planned export/sync work](SPEC.md).

## PDF handwriting: Ink Away

Open a book → top-center → crossed wrench/screwdriver **Tools** tab → **Ink Away (drawing canvas)**. Its notebook workflow can open a PDF and export PNG, JPEG, or a paged PDF. It does not directly annotate reflowable EPUB text. Projects are stored in its `ink away` folder; back that up separately. Palm rejection depends on the KOReader version and device input support. See [Ink Away's current documentation](https://github.com/EmirErtorer/ink-away.koplugin).

If the menu entry is missing, check the folder layout above and restart. If it still fails, record the exact KOReader and plugin versions before troubleshooting.

## Bookerly and other fonts

Amazon provides a font collection on its [official typography page](https://developer.amazon.com/en-US/alexa/branding/echo-guidelines/identity-guidelines/typography). Download it yourself and review the supplied terms; this repository does not redistribute the fonts.

Copy the extracted Bookerly `.ttf` files into `koreader/fonts/` (create that folder if absent), restart KOReader, then choose Bookerly under **Font face**. If the EPUB's font overrides your choice, turn off **Embedded fonts**; changing embedded styles can also change layout. See the [KOReader user guide](https://koreader.rocks/user_guide/).

Change fonts before adding handwriting: reflow can change where strokes appear.


## SimpleUI on the Viwoods Android reader

**User-confirmed October 25, 2026:** SimpleUI 3.0.0 and the patched BookOrbit reader 2.0.0 work together on the originating Viwoods AiPaper Mini with Kindle Fetch 0.10.0. The home screen and Z-Library import/upload/open/reopen test succeeded without a second download prompt. See the [validation record](VALIDATION.md#reader-plugin-200-compatibility--october-25-2026).

[SimpleUI 3.0.0](https://github.com/doctorhetfield-cmd/simpleui.koplugin/releases/tag/3.0.0) provides a configurable home screen, navigation bar and plugin quick actions. Upstream requires **KOReader 2026.03+** and the built-in **CoverBrowser** plugin enabled. Use the release asset `simpleui.koplugin.zip`, extract it, and copy the complete `simpleui.koplugin` folder beside BookOrbit and Kindle Fetch. Restart KOReader and finish SimpleUI's welcome screen. Configure BookOrbit/Kindle Fetch shortcuts using SimpleUI Quick Actions as desired; their menus remain separate from the home layout.

Choose one main UI replacement. SimpleUI and ZenOS automatically disable conflicting UI plugins. [ZenOS](https://github.com/xZenLabs/zen-os) is an Android-capable alternative with broader menu and reader changes; [Burrow](https://github.com/richbeatty/burrow.koplugin) is a library/OPDS-focused public beta requiring KOReader 2026.07.1+ and CoverBrowser disabled. These are KOReader plugins, not replacements for the Viwoods firmware.

The BookOrbit import patch does not depend on SimpleUI. Preserve reader settings and the old plugins before changing either. A stock BookOrbit plugin update can replace the custom search catalog; use the guarded helper only with a supported plugin version. Updating the reader plugin does not update the BookOrbit server or its custom audiobook patches.


## Restore search after BookOrbit 3.13.0

The optional Kindle Fetch bridge is a local addition to the reader plugin. Replacing it with an upstream plugin can remove **Search Z-Library** even though Kindle Fetch itself remains installed. This repair retains the 3.13.0 server and restores the bridge in its bundled 2.6.1 reader source.

On the server, back up the plugin directory, then run:

```sh
python3 scripts/apply_reader_search.py /path/to/bookorbit-source
```

You can also pass the `bookorbit.koplugin` directory directly. For this release, the helper validates both `main.lua` and the catalog against reviewed hashes before changing them. It restores the search/import callback and sets the local version to **2.6.2-local-kindlefetch**. Reapplying is safe, including when the catalog was already repaired but still advertised 2.6.1. Unknown modifications are refused.

Apply this to the directory the server actually packages, including any configured `KOREADER_PLUGIN_SOURCE_PATH`. A native server reads the plugin files and version on demand; no server restart is required. Container deployments must include the patched source in their deployed image or mounted plugin directory.

On the ereader:

1. Connect Wi-Fi and Tailscale when using your private remote connection.
2. Open **BookOrbit → Settings → About & updates → Check for update**.
3. Confirm **2.6.2-local-kindlefetch**, then tap **Update now**.
4. Keep KOReader open until installation finishes, then tap **Restart now**.
5. Open **BookOrbit → Search**, enter a query, and choose **Search Z-Library**. Kindle Fetch 0.10.0 or later must be enabled.

The update package contains plugin code, not personal provisioning credentials. Use the existing updater to retain the reader's settings. Devices too old for safe self-update still require a manual upgrade; do not bypass the server's compatibility gate.

This is a local maintenance version, not an upstream release. The updater compares the three numeric version components: an upstream 2.6.2 is numerically equal to this repair and will not appear newer. Review that release manually; a later numeric version can update normally but may again remove the custom bridge. Revalidate and reapply the bridge after upstream upgrades. Do not apply this version bump blindly to newer plugins.

Validation covers source hashes, idempotency, recovery from the unversioned repair, refusal of a modified main file, and search/import callback behavior. Physical-reader installation and live provider search for this build remain unverified. The local live authenticated update check returned 401 with saved test credentials; it is not recorded as a successful end-to-end update.


## Install Storefront on the reader

[Storefront](https://github.com/ultimatejimmy/storefront.koplugin) is a community plugin that browses and installs other plugins, patches, fonts and screensavers. Follow its [installation guide](https://github.com/ultimatejimmy/storefront.koplugin/wiki/1.-Installation):

1. In the ereader browser, download the plugin from [Storefront releases](https://github.com/ultimatejimmy/storefront.koplugin/releases/latest).
2. Fully exit KOReader. Extract the archive with the device's file manager.
3. Put `storefront.koplugin` directly inside KOReader's `plugins` directory. On Android this is normally `/sdcard/koreader/plugins/`; `main.lua` must be directly inside the plugin folder.
4. Restart KOReader and open **Tools → Storefront**. Use its Plugins, Installed and Updates views to browse and manage community plugins.

The initial Storefront installation is manual. Catalog inclusion and matching of an existing local installation are separate from merely having a GitHub repository. Select the intended owner/repository, especially for forks. Private service plugins are not public catalog entries.

Keep the customized BookOrbit plugin on its server-managed update path. A stock upstream package can overwrite the Kindle Fetch bridge. PageScribe also retains the `fingerink.koplugin` runtime identity; do not install a second handwriting copy when migrating from FingerInk.

## Current plugin release notes

These guides describe published versions, source-only changes, setup and update limitations. A documentation update does not create a new plugin release.

| Project | Current notes |
| --- | --- |
| kindlefetch.koplugin | [Release notes](https://github.com/seshakiran/kindlefetch.koplugin/blob/main/RELEASE_NOTES.md) |
| pagenotes.koplugin | [Release notes](https://github.com/seshakiran/pagenotes.koplugin/blob/codex/viwoods-readme/RELEASE_NOTES.md) |
| dogearbooks.koplugin | [Release notes](https://github.com/seshakiran/dogearbooks.koplugin/blob/main/RELEASE_NOTES.md) |
| bookends.koplugin | [Release notes](https://github.com/seshakiran/bookends.koplugin/blob/codex/viwoods-install-notes/RELEASE_NOTES.md) |
| fingerink.koplugin | [Release notes](https://github.com/seshakiran/fingerink.koplugin/blob/main/RELEASE_NOTES.md) |
| focusreader.koplugin | [Release notes](https://github.com/seshakiran/focusreader.koplugin/blob/codex/timed-focus/RELEASE_NOTES.md) |
| pagescribe.koplugin | [Release notes](https://github.com/seshakiran/pagescribe.koplugin/blob/main/RELEASE_NOTES.md) |
| dictionary-audio.koplugin | [Release notes](https://github.com/seshakiran/dictionary-audio.koplugin/blob/main/RELEASE_NOTES.md) |
| koreader-substack-library | [Release notes](https://github.com/seshakiran/koreader-substack-library/blob/main/RELEASE_NOTES.md) |
| fleuron.koplugin | [Release notes](https://github.com/seshakiran/fleuron.koplugin/blob/codex/viwoods-install-notes/RELEASE_NOTES.md) |
| bookorbit-reading-stack | [Release notes](https://github.com/seshakiran/bookorbit-reading-stack/blob/main/RELEASE_NOTES.md) |
