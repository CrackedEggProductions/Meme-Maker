# Meme Builder

Standalone desktop meme builder for Cracked Egg Productions.

## Features

- image mode and text-card mode
- Frame Maker runtime integration
- classic meme captions plus framed output
- curated meme-font list plus bundled and user-installed fonts
- Omelette-style light/dark theme toggle

## Frame colors and editing

In **Frame Colors**, choose black, red or white separately for the background,
pattern (dots or splatters) and border around the source. You can repeat a
color. Matching the background and pattern makes the pattern invisible.
**Auto** draws from the remaining colors on each render. **All Auto** restores
the original three-color shuffle. These settings work for images and text cards.

Use **Expand** on the canvas or preview for a closer look. **Collapse** returns
to the split view. Text cards use the full preview area. Drag a caption to move
it or use its lower-right handle to resize it. **Preview** renders a new frame.
**Save Meme** keeps that exact render if you haven't changed the design.

**Replace Image** keeps captions and frame settings. **New Image** resets them
after you select a file. Canceling the file picker keeps the current draft.
The sigil stays behind the source, visible through transparency. The main icon
and optional Cracked Egg logo are drawn on top.

## Development

Install dependencies:

```bash
npm install
```

Run the app:

```bash
npm start
```

Checks:

```bash
npm run verify
npm run verify:ui
```

This version fixes asynchronous edit loss, caption/export geometry, EXIF orientation, zero opacity, logo sizing, temporary-file retention and font reloading. Verification includes Python runtime/packaging tests; the UI gate runs the sandboxed app with isolated inputs. Set `MEME_BUILDER_ELECTRON` to a compatible installed Linux Electron runtime when needed. The tray menu shows the running version.

Build the Windows installer:

```bash
npm run dist
```

## Ubuntu Studio 26.04 (amd64)

The application is named **Meme Builder** in the Linux application menu.
Install its Debian package from the download folder:

```sh
sudo apt install ./Meme-Builder-0.1.19-amd64.deb
```

APT installs the declared Python 3, Pillow and desktop-library dependencies.
Open Meme Builder from the application menu as your normal user. Do not use
sudo to launch the application. The Electron renderer does not require Tkinter.
The separate legacy Python GUI still requires Tkinter and Pillow's ImageTk.

Bundled fonts work immediately. User fonts are discovered in `~/.fonts` and
`$XDG_DATA_HOME/fonts` (normally `~/.local/share/fonts`), along with fonts in
system font folders. Restart the app after adding fonts to refresh discovery.
An optional `MEME_BUILDER_PYTHON` environment variable selects a specific Python
executable; that interpreter must have Pillow installed.

Settings and working images normally live under `~/.config/meme-builder`
(or `$XDG_CONFIG_HOME/meme-builder`). Back up that folder and any original or
exported images stored elsewhere. Font paths saved on Windows must be reselected
on Linux.

Install updates with the same `apt install ./filename.deb` command. Uninstall
with `sudo apt remove meme-builder`; the user profile and exported images are
retained. If launch fails, run `meme-builder` from a terminal and retain its
error output. Do not disable AppArmor or use `--no-sandbox` as a workaround.

### Linux build and verification

Use Node.js 24 and Python 3.11+ with Pillow. Run `npm ci`, `npm run verify`,
and `npm run dist:linux`. The installer is written to
`dist/linux/Meme-Builder-0.1.19-amd64.deb`. The build refuses to overwrite a
previous `dist/linux`; back up that directory before rebuilding.

The build packages Electron's Linux x64 runtime and assembles the Debian archive
with Python's standard library. It works on Windows without WSL or Docker and
does not depend on the Omelette checkout. Existing artwork supplies the PNG
icons; regenerate them with `npm run build:icons` if needed.

If the builder's downloader stalls, `MEME_BUILDER_ELECTRON_DIST` can point to an
official Electron Linux x64 ZIP matching the locked Electron version. Verify
its SHA256 against that release's `SHASUMS256.txt` before using this override.

The build runs Python renderer and packaging tests, then independently validates
the installer's checksums, ownership, permissions, Python/font payload, desktop
entry and AppArmor profile. Repeat archive validation with:

```sh
python3 -B scripts/verify-linux-deb.py dist/linux/Meme-Builder-0.1.19-amd64.deb
```

Use `python` instead of `python3` for that command on Windows. Before declaring
a Linux release tested, install it on Ubuntu Studio 26.04 and check menu launch,
image/text-card preview and export, bundled/user fonts, paths containing spaces
and Unicode, restart persistence, and upgrade/removal. Cross-build checks do
not establish actual KDE/Wayland or APT installation behavior.


### Reliability verification

`npm run verify` runs JavaScript syntax checks, Node regressions, Python/Pillow
rendering tests, and Debian package tests. Set `MEME_BUILDER_PYTHON` when using a
specific Python interpreter. No Python package is installed by verification.

`npm run verify:ui` runs real Electron layout and interaction checks plus an
isolated production main/preload smoke: image selection, caption preparation,
Python preview, matching export, file authority, CSP, and navigation blocking.
It uses the existing development Electron, or `MEME_BUILDER_ELECTRON` pointing to
an existing compatible executable. A working display and OS sandbox are required;
the harness never passes `--no-sandbox`. `MEME_UI_ARTIFACTS` chooses the isolated
profile/screenshot directory (the default is a new temporary directory). This
checks source code, not parity with a separately installed package.

### Temporary images

Prepared sources and previews are owned by `temporary-assets.json` in the app's
user-data directory. Each draft retains at most one prepared source and one
preview after operations settle; active readers keep their dependencies pinned.
Matching Save reuses the preview bytes. Replaced generated images are discarded
as soon as no reader needs them. Quitting discards idle current temporary images;
restart also clears generated files left by a previous session. Existing
timestamp-named generated files are recognized, while unknown files and symlinks
are preserved. Selected source images and saved exports are never discarded.

The app does not retain a history of generated images or apply a storage quota.
Quarantine files created by earlier releases remain untouched until separately
removed with the user's approval; new images are never added there.
Reload Fonts refreshes discovery and the browser font cache; missing selected
fonts are reported so an available font can be chosen.
