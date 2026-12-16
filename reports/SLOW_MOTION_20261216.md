# Slow motion and preview timing

## Editing

Right-click a video clip in 2D mode and choose **Slow motion…**. Choose **50%** to double the duration or **25%** to quadruple it. Use **Motion estimation** for moving subjects. Check **Frame blending** if fine details wobble, objects cross or motion changes abruptly. The optional audio slows down with the picture and its pitch falls. For music at the original tempo, leave the option off and put the score on a separate track.

**Render & replace** leaves the source in Media, resets the new clip's in-point to zero and keeps the timeline transform, effects, volume and mask editable. Undo restores the earlier clip. Keyframes retain their existing times. Turn off replacement to make an independent copy. A partial In/Out selection, overlapping edit, transition, link, locked track or existing nonlinear speed curve restricts the operation to **Render to Media**. The worker processes the trimmed source. It does not bake timeline effects or combine a nonlinear speed curve with the selected slow speed. The In/Out option is available on linear clips when the marks intersect part of the clip.

For short shots on a low-memory computer, set preview quality to Low. The dialog defaults to a 640 px long edge on Low and 960 px otherwise. The other limits are 1280 and 1920 px. Choosing a smaller size affects the copy's export quality. If the only goal is faster preview, use **Render preview** instead. That command caches one composited range in memory. Editing invalidates it and export reads the original timeline. Slow-motion copies are media and travel in the saved project.

A render stops at the first of 60 seconds of output, 1,800 frames or 96 MiB of encoded data. Mark a shorter section for longer shots. The worker uses WebCodecs, OffscreenCanvas and a WebM encoder. It rejects sources flagged as potentially transparent. Audio needs a supported decoder and Opus encoding. Cancel stops the worker. A source or project change prevents the result from being applied to the wrong timeline.

## What the renderer does

Video decoding walks source timestamps in presentation order. A pair of neighboring frames supplies all the output samples between them. Both methods use a cut detector to avoid blending across obvious shot changes. The motion option matches small patches in both directions on a luma pyramid, projects the matches onto an intermediate grid, then interpolates color at the estimated positions. It falls back to blending where the displaced samples disagree more than the original pair. The final frame holds at the end of a trim. Full occlusions, large motion, strobing and similar colors across cuts can still cause artifacts.

Reference reading included [Adobe Premiere clip speed and duration](https://helpx.adobe.com/premiere-pro/using/duration-speed.html) and [FFmpeg motion interpolation](https://ffmpeg.org/ffmpeg-filters.html#minterpolate). The editor uses a local TypeScript implementation with no model download. The measurements below compare three OmniFrame methods. No Adobe, CapCut, Resolve or Twixtor executable was benchmarked.

## Interpolation measurements

At 320 × 180, each consecutive triplet of decoded frames supplies two endpoints and one withheld middle frame. The next triplet starts at the previous right endpoint. Each clip contributes up to 75 predictions. Values are mean absolute RGB errors per channel on a 0–255 scale, weighted by predicted frames. Lower is better. Both interpolation options receive the same cut protection.

| Sample | Withheld frames | Hold previous | Blend | Motion | Frames better than blend |
| --- | ---: | ---: | ---: | ---: | ---: |
| Turning subject | 75 | 2.574 | 2.042 | 1.219 | 36 |
| Speed lines | 69 | 5.915 | 5.434 | 4.482 | 67 |
| Camera move | 29 | 2.826 | 1.566 | 1.400 | 19 |
| Sculpted ring | 47 | 10.498 | 7.555 | 6.003 | 47 |
| Animated titles | 44 | 9.633 | 8.281 | 7.287 | 36 |
| Five development clips | 264 | 6.062 | 4.897 | 3.955 | 205 |
| Eighteen additional clips | 1,197 | 1.493 | 1.180 | 1.063 | 622 |

The five development clips informed the fallback rule. With that rule fixed, motion reduced average error by 9.9% on the separate 18-clip set. It won on average on 13 clips. Blending won on five. Pixel error can miss visibly objectionable artifacts, especially in moving edges. The private source material stays outside Git. To repeat the method on other videos, use Node 24 and run the benchmark below. The reported measurements used system FFmpeg. The script also accepts the installed package's default binary.

```sh
node qa/motion-interpolation-unit.mjs
node qa/speed-curves-unit.mjs
FFMPEG_PATH="$(command -v ffmpeg)" REPORT_PATH=/tmp/motion.json node qa/motion-interpolation-benchmark.mjs clip1.mp4 clip2.webm
```

## Playback and validation

The browser test renders a one-second trim into a two-second video. After save and reopen it checks all 48 frame positions and the new 220 Hz frequency of a 440 Hz tone. It also checks cancellation, undo and redo, 25% blending without sound, saving a separate copy on a crowded track, the first frame of a marked selection and a project change.

The stress test combines a 1280 × 720 VP8 source with a 120-frame keyframe interval, a 3840 × 2160 still, a moving elliptical mask, color effects and a quadratic speed curve. It compares five cached samples with fresh composited renders, including a backward seek, and checks that the moving mask covers its expected centers. It times playback at 640 × 360 and observes the playing media element's time against the target source time.

The initial live and cached paths ran at the transport rate and periodically sought back to the curve. Both now estimate the forward rate over the next playback tick and make small drift corrections. Holds and backward portions use paused sampling. In the first before/after test, median absolute clock error fell from 60 to 17 ms live and 63 to 7 ms cached. The 95th percentile changed from 187 to 65 ms live and 153 to 14 ms cached. These are Chromium clock samples. They do not measure speaker latency or guarantee smooth audio through holds, reverse sections or extreme rates. The source-only fixed-rate exporter still restricts audible nonlinear curves. A rendered constant-speed copy has ordinary audio timing.

Run a fresh Vite server on the default port for the browser checks.

```sh
node qa/slow-motion-e2e.mjs
node qa/preview-cache-e2e.mjs
PREVIEW_STRESS=1 node qa/preview-cache-e2e.mjs
node qa/speed-curves-render-e2e.mjs
node qa/compound-source-clock-unit.mjs
```

### Cache repeats and project check

One concurrent build run observed just 16 live playback samples and never observed the accelerated rate while a decoded frame was available. The test now observes rate changes between animation frames as well. It still samples clock error only with decoded media ready. Two repeats passed in both live and cached playback.

| Cache benchmark | First repeat | Second repeat |
| --- | ---: | ---: |
| Preparation, 48 frames | 5.05 s | 6.36 s |
| Cache bytes | 943,069 | 943,069 |
| Live mean render time | 32.31 ms | 21.96 ms |
| Cached mean render time | 0.86 ms | 0.95 ms |
| Live median clock error | 12.66 ms | 15.21 ms |
| Cached median clock error | 9.15 ms | 7.39 ms |

These are internal renderer measurements on software Chromium under varying load. The cost of preparing a preview can outweigh the savings on a single play. Replaying short complex sections benefits most. Cache bytes exclude decoder, image and application memory. The test uses a solid PNG for the large still and covers two seconds of footage. The user's 8 GB laptop was unavailable.

The production test imported three local renders into a project, rendered each at 50% through the clip menu and saved the result with its originals. The ten-second Phase Shift timeline has Snap Zoom and Bloom Iris at the cuts, Black Flash 2 on the middle shot and a separate score. After reopening in a fresh browser page, the editor exported 240 distinct VP9 frames at 640 × 360 and 24 fps. Opus decoded to 10.014 seconds with signal in all ten one-second windows. The embedded videos are flattened renders from the earlier 3D projects. The transitions, score and effects remain editable.

The extracted Debian build launched with a staged runtime on a virtual display, opened Phase Shift and played all three shots. A fresh slow-motion render of the first clip produced a six-second copy in Media and left the attached transition in place. The Linux host had no audio device. Package checks and browser clock measurements cannot verify playback through speakers, a clean installation or the Windows WebView2 runtime.

### Remaining cache observation and packaging checks

One run of the basic preview test measured first-frame mean absolute RGBA error of 67.30 against a newly decoded reference. Three full repeats each measured 1.14. Another 80 independent reference samples of one cache and 20 samples across ten cancel and rebuild cycles also measured 1.14. The original event remains unexplained. The test now records source and cache means, dimensions and range on mismatch. Keep the existing threshold of 7.

The unsigned x64 Windows build passed NSIS archive extraction and an executable byte comparison accounting for Tauri's installer identifier. The Linux package passed 25 file checksums. Both payloads matched 19 checkout resources. The Linux test environment ran the denoiser and four ONNX cutout profiles from both payloads. Windows installation, sidecar launch on Windows, clean Debian setup and macOS remain unverified.
