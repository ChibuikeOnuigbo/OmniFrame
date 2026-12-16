# OmniFrame Desktop (Rust / Tauri)

OmniFrame ships in two forms from one codebase:

| Form | Entry | Notes |
| --- | --- | --- |
| **Web app** | `npm run dev` / `npm run build` | The full editor in any browser. This is the product. |
| **Desktop app** | `npm run tauri dev` / `npm run tauri build` | The same editor inside a native window, driven by a small Rust shell. |

The desktop version is the `src-tauri/` directory: a [Tauri 2](https://v2.tauri.app)
crate that bundles the Vite build (`dist/`) into native installers —
`.msi`/`.exe` on Windows, `.deb`/`.rpm`/AppImage on Linux, `.app`/`.dmg` on macOS.

## What the Rust layer actually does

The shell is intentionally thin. `src-tauri/src/lib.rs` registers five IPC
commands for the web editor.

| Command | Purpose | Used by |
| --- | --- | --- |
| `omniframe_ping` | IPC round-trip health check | QA / debugging |
| `omniframe_desktop_info` | Native OS, architecture, shell version, fullscreen state | The **Desktop badge** in the TopBar |
| `omniframe_toggle_fullscreen` | Toggle the native window fullscreen | Clicking the Desktop badge |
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
the inference pipes and output dimensions. Visual accuracy, the Tauri window
and installer require separate checks.

## Building without a local toolchain (GitHub Actions)

`.github/workflows/desktop-build.yml` builds installers for all four targets on
GitHub runners (Rust + crates.io are available there):

- **Manual run:** Actions tab → *Desktop build (Tauri)* → *Run workflow* →
  download the artifacts from the run page.
- **Release:** push a tag (`v0.1.0`) → a draft GitHub Release is created with
  the Windows/Linux/macOS installers attached.

## Why you might not have seen it before

1. The Rust shell used to be pure boilerplate — it opened a window and did
   nothing native, so nothing in the app indicated a desktop build existed.
2. The bundle had no icon set, so `tauri build` failed at the bundling step.
3. Sandboxed/CI-less environments where `rustup`/crates.io are unreachable
   cannot compile it at all (`tauri build` errors with
   `failed to run 'cargo metadata'`).

All three are addressed: real commands + visible badge, generated icon set,
and an Actions workflow that produces the installers for you.
