# Upstream projects & attribution

This repository supplies deployment helpers and documentation. It downloads application code or container images from the upstream projects below. Their code and assets retain their own licenses; this repository's MIT license does not relicense them.

| Project | Role |
|---|---|
| [BookOrbit](https://github.com/bookorbit/bookorbit) | Ebook library, reader, KOReader integration |
| [Audiobookshelf](https://github.com/advplyr/audiobookshelf) | Audiobook library and playback server |
| [BookBridge](https://github.com/cporcellijr/bookbridge) | Reading/audio integrations |
| [KOReader](https://github.com/koreader/koreader) | Reader application |
| [Stylus Annotations](https://github.com/kerivin/stylus-annotations.koplugin) | Optional EPUB/PDF ink plugin |
| [Ink Away](https://github.com/EmirErtorer/ink-away.koplugin) | Optional PDF/notebook plugin |
| [PostgreSQL](https://www.postgresql.org/) / [pgvector](https://github.com/pgvector/pgvector) | Database and vector extension |
| [Caddy](https://github.com/caddyserver/caddy) | Linux HTTPS proxy |
| [MLX Audio](https://github.com/Blaizzy/mlx-audio) | Candidate for planned native TTS, not installed |

Native app revisions are recorded in `native/versions.json`. Python dependencies are in `native/requirements.lock.txt`; dependencies retain their respective licenses. Container image tags are configurable in the generated Linux `.env`.

Download plugins from their upstream maintainers. Check the applicable licenses before forking or redistributing them. No proprietary fonts, book covers, full books, commercial audiobook recordings, or screenshots of a personal library are shipped here. Product names are used to identify integrations and do not imply endorsement.


## Narration demonstration

`assets/audio/marvin-reading-handoff-sample.mp3` is an approximately two-minute AI-narrated excerpt from *History of Physics* by Jordan Maxwell, with original synthetic music and added narrator commentary. The underlying book text retains its author/rightsholder copyright; the repository's MIT license covers deployment code and does not relicense that text. The sample is not a commercial audiobook recording or a public-figure voice clone. Personal introduction audio, credentials, server addresses and the full audiobook are excluded.

## Optional audiobook creation

`patches/bookorbit-audiobook-studio.patch` modifies the pinned BookOrbit source and is provided under **AGPL-3.0-only**, like upstream BookOrbit. The full license is in [patches/LICENSE](patches/LICENSE). Apply it to the commit recorded in `native/versions.json`; rebuild to obtain the corresponding application. The repository's MIT license does not replace this license.

The optional studio uses MLX Audio, Qwen3-TTS models, faster-whisper, FFmpeg, NumPy, SoundFile and Beautiful Soup. Their licenses and model terms remain their own. Dependencies and model weights are downloaded during private setup rather than redistributed here. The default reference generator creates an original synthetic narrator; personal voice references are never bundled.

## BookOrbit reader search patch

`patches/bookorbit-kindlefetch-search.patch` and `patches/bookorbit-kindlefetch-import-upgrade.patch` modify the BookOrbit **1.5.5** reader catalog from pinned source revision `c0759ea1bf6bd591f40ee0f82e7f109e480ef264`. It retains the upstream project's AGPL terms; see [patches/LICENSE](patches/LICENSE). The patches expose a local search/import handoff to the separately installed [Kindle Fetch](https://github.com/seshakiran/kindlefetch.koplugin) plugin. Neither complete upstream sources nor personalized plugin credentials are bundled here.

`patches/bookorbit-kindlefetch-search-v2.patch` modifies the BookOrbit **2.0.0** reader catalog from release **v3.5.0**, revision `c59dd0118fd0d5d0ecbd716d1d7fde2c97f8e2ea`, under the same AGPL terms. It ports the import handoff to the new native search panel without distributing private configuration. SimpleUI is a separately installed upstream plugin under its own license.

## BookOrbit book-list compatibility patch

`patches/bookorbit-numeric-buckets.patch` modifies the BookOrbit server from release **v3.13.0**, revision `c79c0a58346e229905ce894886e9cfe1333302fc`, under the same AGPL terms. It accepts the title-list `buckets` flag as the JSON number 1 or 0 as well as text, so an add-on that sends a number no longer gets a 400 error. The installer does not apply it: `native/versions.json` still pins an earlier revision. To use it, run `git apply` from a v3.13.0 BookOrbit checkout, then rebuild and restart the server.
