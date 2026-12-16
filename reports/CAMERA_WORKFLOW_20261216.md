# Camera animation and imported titles

## Make a shot

1. Put a background or video on the timeline. Open **3D Scene** and **Browse 3D & Stock Assets**. Under **On this device**, choose **Import GLB** and select a self-contained GLB 2.0 model.
2. Switch to **Camera View**. Use the expand icon to fill the shot with the video plane. The visible rectangle matches the sequence aspect ratio. Drag to orbit, right-drag or Shift-drag to pan and use the wheel to move closer or farther away.
3. Click the diamond to set the first camera key. Move the playhead and adjust the camera. The next key is added automatically. On a key, choose **Smooth**, **Linear** or **Hold** for the following interval. Use the arrows to jump between keys. Click the filled diamond to remove the current key.
4. Save the project as an `.omni` file. Open it in a fresh session and scrub back and forth. Use the export menu for **WebM · Fixed frame rate** or the PNG sequence. Remain in 3D mode for a 3D export.

Unkeyed navigation leaves sculpt undo history alone. After the first key, one drag makes one undo step. The camera interpolates the target and elevation, chooses the shorter orbit across the angle boundary and changes distance by a constant ratio on linear segments. A key's easing applies to the following interval. Before and after the animation the nearest end pose holds. The grid preference and static framing also travel with the project.

## GLB playback

The viewer samples the first nonempty animation with positive finite duration on the project clock. It holds the final pose, including after a backward seek and replay. It fits animated models using the geometry in that final pose. This matters when letters begin off screen. Centering and size conversion live outside the authored hierarchy so original node names, transforms and animation bindings survive. The viewer reuses the loaded model when its transform or wireframe changes.

Local file import checks the GLB header, JSON chunk, mesh list and embedded resources. The per-file limit is 512 MiB and the JSON metadata limit is 16 MiB. Keep geometry and textures embedded. Unsupported geometry compression or invalid mesh contents can still fail in the renderer. The project stores the GLB with the other media.

The viewer renders the selected model over one composited 2D plane. Multiple animated nodes within one GLB can move independently. There is no editor for changing baked letter meshes or selecting other takes. Plan the duration with a background clip and check the export range. The fixed-rate browser export requires WebCodecs. A loaded model alone does not supply a video track.

## Reproduction

Start Vite in a fresh process. Substitute its actual port below.

```sh
export URL=http://127.0.0.1:5173/#studio
node qa/scene-camera-unit.mjs
node qa/camera-path-e2e.mjs
node qa/glb-animation-e2e.mjs
node qa/scene-offline-e2e.mjs
node qa/asset-library-e2e.mjs
```

- The camera test drags the viewport, visits and removes keys, exercises undo and redo, compares rendered pixels after reopening and resizes to 390 pixels wide. It checks the 24 exported PNG centroids against the perspective projection and compares them with the corresponding decoded WebM frames. A flat target avoids measuring changes in the visible sides of a solid cube. A malformed project with duplicate timestamps must leave the active project intact.
- A separate glTF rectangle has a translated parent and differently scaled child axes. The test checks its width and center after project reload and PNG export.
- The animated GLB test builds its own moving square with the same filename and child name. It checks two rejected inputs, an actual file picker, project reload, backward seeking and the final hold. It compares the projected position in every frame with the expected linear travel. The fixture is independent of the private study pack.
- The asset library test exercises a bundled model, mocked Poly Haven responses for three asset types and navigation to Desktop Pack and back. The modal is opened directly to avoid losing a window event while a lazy panel loads.

## Reference study and scope

The supplied turning-title guide, six accompanying tutorial notes, preview video and three GLBs informed this pass. The preview shows independent letter launches, pitches, turns and a readable hold. The project files use the pack's original embedded motion. The supplemental study included sampled frames from a manga edit and a speed-line overlay. These are partial reviews. The notes describe [Blender letter animation](https://www.youtube.com/watch?v=QX0_F44aDAE) and [After Effects per-character rotation](https://www.youtube.com/watch?v=KIESgJnjoaE). Direct YouTube viewing was unavailable. One separate Drive tutorial folder still required Google sign-in.

The three private demonstration projects pair the supplied models with a sky image, a Screen-blended speed-line layer, a background zoom and a camera move. FFmpeg prepared the browser-compatible speed-line source. OmniFrame imported the models, composited the shots and exported the finished clips. A fourth project pairs an editable sculpted torus with a three-key camera move and a moving background. The projects are silent. Source media, downloads, installers and rendered examples stay outside Git.

See [previous playback and packaging checks](PLAYBACK_WORKFLOW_20261216.md) for preview caching, audio, test hardware and export limits. This pass does not establish automatic motion estimation, camera solving, optical-flow slow motion or complete parity with commercial editors.

## Results on 16 December 2026

| Private project | Editable timeline | Video from the production browser build |
| --- | --- | --- |
| SHIFT | Four camera keys, five animated letters | 90 distinct frames, 30 fps |
| RIFT | Four camera keys, four animated letters | 90 distinct frames, 30 fps |
| VIZZ | Four camera keys, four animated letters | 90 distinct frames, 30 fps |
| Halo Camera | Three camera keys, 216 mirrored sculpt dabs | 96 distinct frames, 24 fps |

All four projects reopened in fresh Chromium sessions. The fixed-rate WebM exports decoded as 640 × 360 VP9. The original bytes of each imported GLB were present in the corresponding project. The editor keeps at least five seconds of timeline space. The examples keep the sky visible throughout that space, start at zero and use the In and Out points for the three- or four-second edit.

The production build passed 16 bundle checks including deferred loading and CPU cut detection. Startup transferred 445 KB of JavaScript. The staged Windows and Debian frontends matched the tested build. Type checking and the high-severity source gate passed with 269 scan findings remaining. The browser checks and unit suites cover the paths above. They are not a throughput measurement on an 8 GB laptop.

The Debian package passed all 25 payload checksums. Its extracted executable opened the title project on a 1366 × 768 virtual display. Captures showed separate letters entering the shot, settling and holding over the sky. The Nocturne project also played. This runner has no audio device and emitted GTK event and ALSA warnings. A clean OS installation and audio playback still need a hardware check.

The unsigned Windows x64 NSIS installer was cross-compiled on Linux. Its archive passed integrity checks. The extracted application matched the built executable after the Tauri installer stamp. Both packages matched 19 expected resources and passed denoise and four cutout model checks using the Linux test harness. The Windows executable has not been run on Windows.
