# OmniFrame Desktop (Rust / Tauri)

The browser and desktop apps share the editor and rendering engine.

| Form | Entry | Notes |
| --- | --- | --- |
| **Web app** | `npm run dev` / `npm run build` | Open the Studio route in a browser. Codec support varies. |
| **Desktop app** | `npm run tauri dev` / `npm run tauri build` | Opens Studio in the system webview and supports local Python inference. |

The desktop version is the `src-tauri/` directory: a [Tauri 2](https://v2.tauri.app)
crate that bundles the Vite build (`dist/`) into native installers —
`.msi`/`.exe` on Windows, `.deb`/`.rpm`/AppImage on Linux, `.app`/`.dmg` on macOS.

## Desktop commands

The shell is intentionally thin. `src-tauri/src/lib.rs` registers five IPC
commands for the web editor.

| Command | Purpose | Used by |
| --- | --- | --- |
| `omniframe_ping` | IPC round-trip health check | QA / debugging |
| `omniframe_desktop_info` | Native OS, architecture, shell version, fullscreen state | Top bar |
| `omniframe_toggle_fullscreen` | Toggle the native window fullscreen | Fullscreen button |
| `ai_denoise_wav` | Denoise local WAV bytes | Voice Isolation with Omni Denoise |
| `roto_segment` | Generate a grayscale mask from a PNG | RotoMask saliency models |

The TopBar shows its fullscreen control only inside the desktop build.

The desktop shell opens Studio directly in a 1200×700 window. Window settings and the content security policy live in
`src-tauri/tauri.conf.json`. App icons live in `src-tauri/icons/` (regenerate
everything from a single 1024×1024 PNG with `npx tauri icon <source.png>`).

## Building locally

Prerequisites: Node 20+, Rust via [rustup](https://rustup.rs), plus the
platform extras from the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/)
(Windows: WebView2, included in Windows 10/11; Linux: `libwebkit2gtk-4.1-dev
libgtk-3-dev librsvg2-dev patchelf`; macOS: Xcode CLT).

```bash
npm ci                 # installs @tauri-apps/cli + @tauri-apps/api
npm run tauri dev      # desktop window with hot reload (runs vite under the hood)
npm run tauri build    # release installers in src-tauri/target/release/bundle/
```

### Debian and Ubuntu preview builds

Run `npm run tauri -- build --bundles deb --ci` on Linux. The generated package declares GTK, WebKitGTK and GStreamer playback dependencies. Install the matching architecture with the system package manager so it resolves those dependencies. The Rust lockfile keeps Tauri on the same 2.12 minor line as the JavaScript bridge. Update both together.

Preview renders are session data on the desktop as well as the web. Fixed-rate WebM is available when the system webview exposes the required WebCodecs encoders. The regular Video and PNG sequence options remain available independently of that encoder path.

## Optional native ONNX inference

The installer carries the sidecar scripts and local model files. Python and
its libraries are separate. To enable native CPU inference, create a Python
3.11+ virtual environment and activate it before launching OmniFrame. On
Windows the app looks for `python.exe` on PATH. Linux and macOS use
`python3`. Use absolute PATH entries. Python runs with `-E`, so configure
dependencies inside the environment instead of relying on PYTHONPATH.

```bash
python -m pip install numpy scipy soundfile onnxruntime opencv-python-headless
python scripts/python/fetch_u2netp.py  # optional, before building
npm run tauri dev
```

Development uses the checkout's `public/models` and `scripts/python` directories.
Packaged builds use `models` and `scripts` under Tauri's resource directory.
Review [U²-NetP distribution notes](U2NETP.md) before including that optional
model in an installer. Without Python, Omni Denoise and the saliency models
retry locally through WebAssembly. SAM uses the web runtime.

Run `python qa/desktop-sidecar-inference.py` from the repository root with the
dependencies above and `rustc` on PATH. This compiles the Rust sidecar module,
stages files according to the resource map and exercises both layouts with
synthetic WAV and PNG inputs from an unrelated working directory. It checks
the inference pipes and output dimensions.

To test files from a specific release, extract the installer built from the
same checkout and point `--resources` at the directory containing `models`
and `scripts`. The test compares the extracted files byte for byte with
their sources before running inference from a temporary copy. The local
U²-NetP model is optional. A different host can check the payload this way.
Launching the app on the target system remains a separate test.

```bash
dpkg-deb -x path/to/OmniFrame.deb unpacked
python qa/desktop-sidecar-inference.py --resources unpacked/usr/lib/OmniFrame
```

## Building without a local toolchain (GitHub Actions)

`.github/workflows/desktop-build.yml` builds installers for all four targets on
GitHub runners (Rust + crates.io are available there):

- **Manual run:** Actions tab → *Desktop build (Tauri)* → *Run workflow* →
  download the artifacts from the run page.
- **Release:** push a tag (`v0.1.0`) → a draft GitHub Release is created with
  the Windows/Linux/macOS installers attached.
