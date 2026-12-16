# Camera depth and 3D playback

16 December 2026 · Cycle 39

## Make a layered shot

1. Put a background on the bottom video track, with the title and masked foreground on separate tracks above it. Keep source artwork large enough to fill the frame.
2. Open **3D → Camera View**. Use **Frame video plane** for a straight-on view. The button with stacked layers opens **Layer depth**.
3. Choose **Spread layers** to bring the upper tracks forward, or select a percentage on each visible track. The track numbers match the timeline. A padlock prevents changes. **Reset depth** returns unlocked tracks in the list to Base. Each batch has its own Undo step.
4. For a camera without keys, choose **Slide left**, **Push in** or **Slide right**. Each move creates two editable smooth keys spanning the marked range or the sequence content. The options disappear when keys exist to protect that animation. Resetting depth keeps camera keys.
5. Play, scrub, then export from Camera View. For slower computers choose **Settings → Playback & Performance → Laptop**. **Lower resolution during 3D playback** uses Low while playing and restores the selected size on pause. Fast and Laptop enable it. Balanced and Full disable it. Full quality, original-size stills and export bypass the reduction.

The accompanying private project *Aphelion* opens three seconds in. Seek to the start to see the title rise behind the ridge. The seven clips include a star field, planet, animated text, two masks from the same mountain photograph, moving light and a new six-second score. The four images carry their supplied Drive references in the project. The five embedded media files matched their originals byte for byte. The project and sources stay outside the repository.

## How the image is built

[Adobe's 3D layer guide](https://helpx.adobe.com/after-effects/using/3d-layers.html) describes depth, camera movement and layer interaction. OmniFrame uses a smaller set of positions shared by timeline tracks. Each video track can stay on Base or move 12%, 24%, 36% or 48% of the way to the straight-on fill camera. Moving a track forward shrinks its world dimensions proportionally so its original framing is preserved at that camera position. Moving the camera sideways then displaces nearer objects farther across the screen. The presets leave room for motion at the edges of a filled background.

- The shared playback renderer composites each group into a transparent surface. Masks, keys, clip effects and track transitions run there. Tracks at one depth keep timeline order. Adjustment layers affect their own group. For a cross-depth Screen or Add overlay, give the overlay its own level. The bottom active clip sets the group's blend against deeper surfaces. Other cross-depth modes fall back to Normal.
- Both the live 3D canvas and offline scene export use the same surfaces. Only a complete frame replaces the previous set. Canvas buffers are reused and inactive surfaces and textures released. Projects without depth allocate no raised surfaces. Returning to 2D restores flat timeline compositing.
- Unlit video and artwork bypass the filmic tone mapping used on lit models. This corrects a color shift on the old base plane and may change colors in existing 3D projects.
- The four extra levels bound the number of surfaces. At 960 × 540, their front and back RGBA buffers together can take about 16.6 MB. At 3840 × 2160 that estimate rises to 265 MB before GPU textures, the base plane, decoded media and scratch storage. Playback quality matters on an 8 GB computer.
- A separate cache for resized JPEGs used during playback now budgets six million pixels across up to twelve photos, roughly 24 MB of raw RGBA. Each entry is limited to two million pixels. Previously three entries could evict one another every frame on a four-photo shot. This limit covers only the resized JPEG cache.

## Playback measurements

The initial paired runs used the same camera edit with and without the JPEG cache change in software Chromium at a 1366 × 768 viewport. Each pass ran from 0.1 to 4.1 seconds. Automatic playback reduction was off. Draws include repeated source times. Mean render time measures the program compositor and excludes the 3D draw and display costs.

| Preview | Draws/s before | Draws/s after | Mean program render before | Mean program render after |
| --- | ---: | ---: | ---: | ---: |
| Low, 426 × 240, first run | 20.6 | 30.3 | 19.30 ms | 6.37 ms |
| Medium, 854 × 480 | 13.2 | 13.9 | 29.17 ms | 28.99 ms |
| Low, 426 × 240, second run | 20.8 | 28.7 | 17.49 ms | 6.53 ms |

An independent repeat with automatic reduction enabled measured 426 pixels while playing and 854 on pause for Medium, 426 and 960 for High, and 960 throughout for Full. Results vary with host load. The exported file has a fixed 24 fps. These are cloud measurements. The target HP laptop has not been measured.

## Reproduce the checks

Use Node 24 and the locked dependencies. Run `node qa/track-depth-unit.mjs` for geometry, camera travel, depth validation and distribution. Start the development server and set `URL` to its studio address, for example `http://localhost:5173/#studio`. Then run the following commands.

```sh
node qa/track-depth-e2e.mjs
node qa/depth-overlap-e2e.mjs
node qa/performance-settings-e2e.mjs
PREVIEW_STRESS=1 node qa/preview-cache-e2e.mjs
node qa/track-depth-playback.mjs /path/to/Aphelion.omni
```

The last command also accepts another saved Camera View project with at least 4.1 seconds of material. It measures Low, Medium and Low, followed by Medium, High and Full with automatic reduction enabled. Each run uses an isolated browser profile.

- The three-target test measured 72 positions across 24 PNGs against perspective predictions, then compared all 72 to decoded WebM positions. Tolerances were 1.1 and 1.2 pixels respectively. It also checked the middle mask, undo, reset, reverse seeks, pixel agreement after reopening and rejection of invalid depth before project replacement.
- The production overlap test checked occlusion against a 3D mesh, transparency, Screen, Add, hidden and locked tracks, trim boundaries and the size change during playback. The production build passed 16 bundle checks with 447 KB of initial JavaScript transferred. Type checking and the high-severity source gate passed. The scanner still reports 269 findings below that gate.
- The production editor reopened *Aphelion* and exported a 960 × 540 VP9 WebM in 44.6 seconds. FFmpeg decoded 144 distinct frames and 6.014 seconds of Opus audio with signal in every second. The 12-frame contact sheet shows the title passing behind the masked ridge and the final fade.
- A separate 720p video stress test created a 48-frame 640 × 360 playback cache. The program renderer averaged 11.57 ms live and 0.36 ms cached with audio and rate changes detected in both runs. This is the 2D cache. 3D playback uses the resolution control above.
- Browser regression coverage included camera framing and animation, offline scene rendering, GLB animation, sculpting, settings, slow motion, menus, live tools, responsive layout and compound edits. The separate speed curve suite passed 120 pixel comparisons and 15 silent moving exports.
- Windows x64 NSIS and Debian amd64 packages built. The extracted Windows executable matched the build after accounting for the installer identifier. The Debian package passed 25 file checks. The 19 resources in each payload matched the checkout. Denoising and four ONNX cutout models ran against each payload in a Linux Python environment. The extracted Debian app opened and played the project using a staged runtime and a virtual display. The desktop had no audio device. The Windows build is unsigned. A clean Windows install, upgrade, uninstall, native inference and actual WebView2 playback remain to be tested.

The tutorial folder returned a Google sign-in page. The two accessible collections provided source assets. No lesson completion or full commercial editor parity is claimed.
