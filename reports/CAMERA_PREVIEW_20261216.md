# Render a camera preview or a marked range

16 December 2026 · Cycle 40

## Use it

1. For a small laptop start with **Settings → Playback & Performance → Laptop**. Full quality bypasses rendered previews.
2. Right-click a visual timeline clip. Choose **Render preview** in 2D or **Render camera preview** in 3D Camera View. The command renders the whole visible composition for the duration of that clip.
3. For a short section across a cut, set **In** before the transition and **Out** after it. Right-click a visual clip and choose **Render In/Out preview**. This option appears when the marks differ from the clip boundaries. The green line covers only the cached portion of each affected visual clip.
4. Press Play. The original timeline supplies the audio. Pause or scrub to see the live layers. Edit the clip, mask, camera, object or track to invalidate the preview. **Clear preview** releases it explicitly. A new render replaces the previous range.

The workflow draws on Adobe's [Render In to Out documentation](https://helpx.adobe.com/premiere-pro/using/rendering-previewing-sequences.html). OmniFrame keeps one temporary preview in the current browser tab or desktop window. It expires on close, project replacement or a change between 2D and 3D. The project contains the editable originals. Export uses those originals.

## What the cache does

- A separate program sampler seeks and composites each source at the requested time. The 3D camera samples the corresponding keys and model pose, renders into a private output, and restores the working camera, textures, depth layers and pose before returning. This avoids moving the playhead during generation.
- Camera View displays decoded frames directly over the 3D viewport. A frame already on screen costs no additional canvas copy on faster displays. On a cache miss the live renderer can take over. Audio playback and rate changes continue on the live timeline.
- The caps are 60 seconds, 96 MiB of compressed JPEGs, up to 30 fps and up to seven decoded frames in steady state. Resolution is limited to 854 pixels on the longest side, or 426 on Low and with the lower-resolution 3D playback option enabled. Decoded frames, the working scene and browser graphics memory are additional costs.
- Cancel stops the job and releases its frame and renderer resources. Pausing, scrubbing, auditioning, Full quality and export bypass cached playback. Object editing and sculpting retain their live viewport.

## Measured results

*Aphelion* is a six-second 960 × 540 project at 24 fps. With Medium preview and automatic resolution reduction off, preparation took 19.95 seconds. The cache held 144 images at 854 × 480 in 14,686,766 bytes (14.0 MiB). The same software Chromium session at 1440 × 900 ran six passes in the order live, cached, cached, live, live, cached.

| Playback | Elapsed across three passes | Live WebGL draws | Cached camera frames displayed | Mean program render time |
| --- | ---: | ---: | ---: | ---: |
| Live | 18.13 s | 238 | 0 | 22.06 ms |
| Cached | 17.98 s | 5 | 417 | 0.55 ms |

This gives 13.1 live scene draws per second against 23.2 cached frame presentations per second. Five live draws occurred in the cached passes. A camera presentation is counted only when the displayed bitmap changes. An uncached WebGL draw can repeat a source timestamp. Program render timing omits GPU and display work. These are cloud measurements. Test the target laptop separately.

The production browser run used the right-click command. It took 23.1 seconds to prepare the six-second shot. The four-second sample showed 95 cached camera frames with no live scene draws, detected an audio playback event and restored the live view on pause.

## Verification

- A 320 × 180 test moved the camera past a rotating cube and an animated masked layer over a moving video. The cache stayed within a mean absolute RGB difference of 3.67 levels out of 255 on each of 24 frames against an offline PNG export. The test checks cancellation, the unchanged paused scene and playhead, leaving the range, camera edits, scrubbing, Full quality, 2D clip splits and clearing the range.
- In the private *Phase Shift* project the marked intervals 2.5–3.5 s and 6.5–7.5 s crossed Snap Zoom and Bloom Iris. All 48 cached frames were compared with PNG exports at 640 × 360. The largest per-frame mean absolute RGB differences were 2.30 and 2.24 levels respectively.
- The 720p stress test exercised retiming, an animated mask, cached audio and a 48-frame 640 × 360 preview. A separate 13-suite browser pass covered performance controls, menus, live tools, responsive layout, camera, depth, offline export, GLB animation, sculpting and slow motion. Twelve unit suites passed. Type checking and the high-severity source gate passed with 269 lower-severity findings. The production bundle passed 16 checks and transferred 449 KB of initial JavaScript.
- The extracted Debian amd64 application opened *Aphelion*, rendered the camera preview via the menu, played it and cleared it. The test ran with a staged WebKit runtime and a virtual display without a physical audio device. Forcibly destroying the X11 window at test teardown caused a BadDrawable error. A fresh launch followed by a normal WM_DELETE_WINDOW request returned exit code zero.
- Both desktop payloads matched 19 resource checks. The extracted Windows binary matched the compiled executable after accounting for the installer stamp. WebView2Loader matched too. The Debian package passed 25 file checks. Denoising and all four included ONNX cutouts ran against both payloads under Linux Python. Windows installation, signing, playback, native inference, upgrade and removal remain unverified.

## Reproduce

Install the pinned dependencies and run Vite. Set `URL` to its local studio address. The camera test generates its own media. The benchmark takes any local project and a unique clip name. For 3D projects save in Camera View first.

```sh
node qa/camera-preview-e2e.mjs
PREVIEW_STRESS=1 node qa/preview-cache-e2e.mjs
node qa/benchmark-project-preview.mjs /path/to/Aphelion.omni "Ice shelf"
```

A separate 23-second screen guide shows the actual production editor. It condenses the processing wait and uses captions. The project files, footage, recordings, packaged binaries and QA images stay outside this repository.
