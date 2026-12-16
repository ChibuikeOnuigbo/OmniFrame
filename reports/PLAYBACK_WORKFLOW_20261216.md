# Rendered previews and offline export

16 December 2026

## Using the editor

Right-click a clip on a visible video track and choose **Render preview**. The green line marks the cached part of the clip. Layers, animated effects, drawings and transitions are composited into that preview. Sound still follows the live timeline. Changing the project invalidates the preview. Choose **Clear preview** in the clip menu or turn it off in Performance settings.

The cache holds one range in this session, up to 60 seconds, 96 MiB of JPEG data and 30 fps. It uses the project's frame rate or preview rate when lower. Low quality caps the longest edge at 426 pixels and the other supported profiles at 854. The decoder follows the playhead with a seven-frame window. A missing frame falls back to live rendering. Paused inspection, scrubbing, Full quality, 3D mode, effect auditions and exports bypass the cache. It leaves the original project and media untouched.

For an edit with dense effects, open the export menu and choose **WebM · Fixed frame rate**. Use In and Out for up to 60 seconds. The editor waits for the next complete project-size frame before encoding. The option requires WebCodecs. It chooses a supported VP9 or VP8 encoder and uses Opus for audio. It rejects unencodable audio, audible speed ramps and retimed compounds. Use the regular **Video** path for those cases. The fixed-rate path limits decoded audio to 96 MiB and output to 192 MiB. PNG sequences share the same frame clock.

## What the private test project exercised

*Nocturne* used four high-resolution backgrounds, three moving Screen overlays, animated type and a ten-second score. The original media came from the supplied overlay pack and an existing test score. FFmpeg converted the incoming overlay files to browser-compatible VP9. OmniFrame did the editing, compositing, timeline animation, transitions, save, reopen, audio mix and final video encoding. The source links and attributions travel with the project. The project, reference downloads and renders remain outside Git.

| Timeline | What was exercised |
| --- | --- |
| 0–2.5 seconds | Star field and dust move at different scales behind an animated title. Snap Zoom leads into the city. |
| 2.5–5 seconds | Pan and rotation across the city, Black Flash, violet dust, light streaks and Shutter Whip. |
| 5–7.5 seconds | Star field, Black Flash 2, particles and Bloom Iris. |
| 7.5–10 seconds | Canopy reveal, foreground embers and an opacity fade. |

The first review exposed an unintended source-over reset for ordinary footage. Its black overlay obscured the background. WebKitGTK also skipped Screen blending when drawing decoded video directly. Video blends now go through a reusable canvas. During playback a late overlay can miss its first frames while the underlying scene continues. Export and offline preview sampling still wait for the decoder. A separate motion-only cache holds up to three scaled JPEGs, each at most two megapixels, on Low and Medium.

The first live VP9 capture on the cloud runner produced 151 frames after the browser blend fix. The production fixed-rate menu produced 240 frames at 24 fps, 960×540, with 48 kHz Opus. The container reported 10.020 seconds including audio packet padding. Decoded sample frames were visually reviewed at half-second intervals. A separate 320×180 fixture checked the exact 15 output frames over a 625 ms range, decoded audio, a moving plate under image and video overlays, Screen and Multiply keyframes, abort and state restoration.

## 3D export

The companion project *Halo* places a sculpted torus in front of an animated star field and dust footage. The ring uses 216 mirrored Pinch and Carve dabs. The project retains the geometry, both layers, keyframes and source credits. The viewport camera is local to the session. To reproduce the shot, open the project, enter 3D, choose **Camera View** and zoom in six wheel steps over the canvas. Choose **WebM · Fixed frame rate** for the four-second render. The project is silent.

Live recording first produced 15 frames under software WebGL while another build was running. Offline export now samples the scene at each project timestamp, uploads the matching composited video plane and renders through the existing 3D export camera at project resolution. The camera holds its initial view throughout offline export. The viewport skips its duplicate draw. Both WebM and PNG sequence support this path. Scene edits interrupt the job. Grid, axes and other editor guides stay out of the image.

The 640×360 offline render produced 96 distinct decoded frames at 24 fps. A separate keyed test rotated a bar on a black plate. It checked 12 distinct poses, agreement between decoded WebM and PNG pixels, trimming to the marked half-second range, an interrupted render and restoration of the playhead. Run `node qa/scene-offline-e2e.mjs` against a local Vite Studio server with WebGL 2 and WebCodecs.

## Performance measurements

The Linux cloud runner had a four-CPU quota and 32 GiB of memory. The HP laptop was unavailable. The test opened the saved project, selected Medium at a 30 fps preview cap, cached the 2.5-second city shot at 854×480 and 24 fps, then alternated three live and three cached plays. The measurements count program-monitor presentations, which can repeat a source frame. Render time measures the synchronous renderer, excluding asynchronous JPEG decoding. Preview speed depends on other work running on the computer.

| Final run | Live | Cached |
| --- | ---: | ---: |
| Mean synchronous render time per presentation | 17.22 ms | 1.02 ms |
| Program monitor presentations per second | 27.9 | 30.2 |

Preparing the 60 frames took 3.60 seconds and used 8.41 MiB of compressed data. An earlier run of the same build measured 19.97 ms live and 1.41 ms cached, with 4.28 seconds of preparation. Rendering a preview pays off most when replaying a demanding shot several times. A separate test using a graded video checked that audio remained audible and that seeking outside the cached range restored live rendering.

With the development server on port 5173, repeat the measurement using `node qa/benchmark-project-preview.mjs path/to/Nocturne.omni "Blue hour"`. Other projects work with a unique clip name in the active sequence. The script uses a disposable browser context. Set `URL` for a different local Vite port and `PW_EXE` for a specific Chromium executable.

## Verification

- TypeScript, source lint with the high-severity gate, a production build and all 16 bundle checks passed. Production cut detection executed the ONNX model using the hashed WASM file. Removing the distribution copy reduced the local build directory from about 256 MiB to 158 MiB. The development runtime is generated under the ignored `ort-runtime/` path.
- Browser checks covered preview caching, fixed-rate WebM, frame ZIP, live export failures, proxies, context menu bounds, live MCP, responsive workspaces, temporary effect previews, sculpting, the desktop bridge, denoise and the unified audio model. For the audio tests, run `node qa/generate-music-beds.mjs` and keep the existing Python evaluation report available. Set both `URL` and `TEST_URL` to the Vite Studio route for those tests.
- The speed suite passed 120 media-pixel comparisons and 15 moving-video exports. Additional checks covered compound clocks, project reset, smart patch, deformation, audio math, drawing primitives, glitch and device rendering, and blend keys. The final export of *Nocturne* had a normalized audio cross-correlation of 0.997 with the original score, with a peak at zero samples of offset after mono decoding at 48 kHz.
- The sculpt tests verified a real pointer stroke, geometry changes, seam preservation, undo, reopening, OBJ round trips and WebGL fallback. Across five primitives, incremental mesh updates took 0.11–0.55 ms at the median of the final 32 dabs of a 256-dab sequence. This excludes picking and display time.
- Tauri 2.12.7 built a Debian amd64 package with the 2.12.1 JavaScript bridge. The prior unconstrained Cargo resolution selected 2.13 and failed the package compatibility check. The lockfile and minor-version constraint prevent that mismatch. The Debian package declares GStreamer, GTK and WebKitGTK dependencies. The Rust/Python pipe ran denoise and four roto models in development and simulated installed layouts.
- Across seven window widths from 320 to 1366 pixels the camera test checked that both toolbars fit. It changed a sphere to a torus, undid the edit and opened Sculpt on a 390-pixel screen. Additional tests exercised 15 perspective fits, playing footage on the 3D plane, keyframe curves, scene and material picking, and transferring a camera-space rectangle to Drawing.
- The Linux smoke test extracted the package, checked all 25 payload checksums and launched its executable in a 1366×768 virtual display. This runner used a private GTK/WebKitGTK installation with its helper path relocated. GTK logged two widget event warnings during automation. The native file picker opened the project and playback reached all four scenes. The runner had no physical audio device.
- The Windows test build uses the cross-compiled x64 GNU target with NSIS. The toolchain marks this path experimental. The installer is unsigned and needs WebView2. It requests the Microsoft bootstrapper if the runtime is missing. Tauri recommends a native Windows MSVC build for distribution. Clean-machine installs, Windows execution, signing and macOS packaging remain unverified.
- The Windows archive passed the 7-Zip integrity test. The extracted x64 application matched the release executable after accounting for Tauri's NSIS marker. The WebView2 loader matched byte for byte. Both installers used the same frontend files tested in production Chromium. Each package contained 19 matching script, model and metadata files. The Linux Rust/Python test harness ran denoising and all four bundled cutout models using the extracted files from each package. The harness also detected a missing model and a changed script in deliberately altered copies.

## Reference scope

The two accessible Drive collections exposed 2,311 entries including folders. These are listing results and can be incomplete where Drive paginates. The direct tutorial folder required Google sign-in. The session had no Local Video Studio connector, and direct YouTube access was unavailable. The supplied study index contained additional links, some of which returned 404. Titles and third-party notes do not establish that the underlying videos were watched.

Sampled frames from the accessible After Effects fundamentals and advanced demonstrations, distortion walkthroughs, camera sway example and tutorial reel informed the checks above. Their layered motion and impact timing are represented in the test project. A true 3D camera solve, automated foreground holdouts, optical flow equivalent to Twixtor and complete feature parity remain separate work. Blender 4.3.2 exposed the Pinch brush and X-axis symmetry locally. OmniFrame's primitive tools have their own geometry implementation.

- [Adobe Premiere preview files](https://helpx.adobe.com/premiere-pro/using/rendering-previewing-sequences.html) and [Render and Replace](https://helpx.adobe.com/premiere-pro/using/render-replace-effects-compositions.html)
- [After Effects 3D layers](https://helpx.adobe.com/after-effects/using/3d-layers.html) and [time remapping](https://helpx.adobe.com/after-effects/using/time-stretching-time-remapping.html)
- [Blender brush reference implementation](https://github.com/blender/blender/blob/main/source/blender/editors/sculpt_paint/mesh/brushes/pinch.cc)
- [Mediabunny](https://www.npmjs.com/package/mediabunny/v/1.66.8) supplies the WebM writer and codec interfaces. It is loaded only when needed. The distributed notice includes its source link and MPL 2.0 license.
