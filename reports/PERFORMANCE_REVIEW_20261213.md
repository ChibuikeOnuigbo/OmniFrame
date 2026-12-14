# OmniFrame performance review · 13 December 2026

## Settings for an 8 GB laptop

Start with **Settings → Playback & Performance → Laptop**. This caps the long edge at 854 pixels and the preview at 30 fps. Fast lowers that edge to 426 pixels. Both profiles prefer prepared proxies and use single timeline posters to avoid background thumbnail decoding. Pick **Prepare selected** for a video with slow seeking. Keep the tab visible until preparation finishes. For dense compositions, try the 15 fps limit. Inspect masks, small text and color at full quality before export.

First use starts at Medium and 30 fps if the browser reports at most four CPU threads, at most 4 GB of memory, or at most eight threads together with at most 8 GB of memory. Filmstrips remain on until you switch them off or choose Laptop or Fast. Other profiles retain High and 60 fps. Saved choices take precedence. Browsers often cap the memory value at 8 GB, so that reading alone cannot identify this laptop. The Low and Medium resolution limits now apply to the working 3D canvas as well. Export uses the original source and sequence dimensions.

## Measured changes

The baseline was `2710eb4e`. Tests used Linux cloud CPUs, Node 24 and the project's headless Chromium. Browser rendering used software graphics. Concurrent loads varied. The HP, a Windows desktop build and other editors were unavailable for timing.

| Measurement | Before | After | What was measured |
| --- | ---: | ---: | --- |
| Empty editor demo image requests | 15 | 0 | 11,723,265 bytes of unnecessary assets avoided |
| 300-clip selection | 81.45 ms | 18.65 ms | Median of three run medians for the timeline changes |
| 20 playhead updates | 13.20 ms | 2.75 ms | Same comparison, without decoding |
| Median image effect at 320×180 | 4.13 ms | 2.17 ms | 156 examples, seven timed draws after warmup |
| Median image effect at 960×540 | 25.62 ms | 19.18 ms | 160 examples, 46 still took over 33.33 ms each |
| Save eight distinct 8 MiB sources | 1,550 ms | 491 ms | Median of five Node processes per revision |
| Peak process memory during those saves | 587 MiB | 262 MiB | Includes source data and Node |
| Save eight references to one 8 MiB source | 984 ms | 160 ms | Median save time, archive shrank from 64 to 8 MiB |
| Peak process memory with repeated references | 501 MiB | 108 MiB | Same test, including input |

The three-run timeline comparison substituted the baseline versions of Timeline, ClipFilmstrip, markers and the store. A later smoke test after additional memoization measured 12.7 ms for selection and 2.2 ms for 20 playhead updates. It deferred 38 of 40 offscreen thumbnail strips. Separate checks produced 14 distinct video tiles and 14 distinct nested composite tiles. An overloaded run exposed a 320 ms timeout that could discard the entire strip. The sampler now handles metadata, seeks and LUT loads within one 1.5-second deadline per tile, with cancellation on removal.

[Effect benchmark](EFFECT_BENCHMARK.md) covers all 305,009 registered IDs at 48×27 and the larger samples. Thousands of generated variants share kernels. The small-frame sweep exposed 20,974 fully transparent outputs, mostly repeat radii beyond the test image. Only a sample was rechecked at larger size. Motion quality across every preset remains unverified. [Adobe and Resolve comparison](EDITOR_COMPARISON.md) documents the workflows and vendor sources.

## Sculpting

Use **3D Scene → Sculpt**. Drag to Raise, Carve, Flatten or Smooth. Hold **Shift** for temporary smoothing, **Ctrl** to reverse Raise and Carve, **Alt** to orbit and the right button to pan. A pen scales strength with pressure. The outline shows the projected brush area. A gesture creates one undo step. Undo or Reset remains available at the 256-dab limit.

The benchmark appended 256 dabs alternating Raise, Carve and Flatten, then compared the final vertices with complete replay. These medians cover the final 32 mesh updates per primitive. Picking, display and input latency are outside the measurement.

| Primitive | Replay per dab | Incremental per dab |
| --- | ---: | ---: |
| Cube | 5.766 ms | 0.830 ms |
| Sphere | 2.275 ms | 0.241 ms |
| Torus | 2.741 ms | 0.343 ms |
| Plane | 3.303 ms | 0.305 ms |
| Diamond | 1.425 ms | 0.109 ms |

Smooth uses neighboring vertex heights along the brush normal, with shared positions across face and texture seams. Its tests cover a reduced peak, unaffected vertices outside the brush, seam continuity, incremental replay, undo and an exact OBJ comparison after reopening. A project containing Smooth strokes requires a version that recognizes the new brush. Imported meshes remain outside this sculpting workflow.

## Browser and export checks

- A four-thread browser at 1366×768 passed startup, preference persistence, mask, inversion, double-LUT and Glitch NG pixel checks, including a run at 4× CPU throttling. Throttling simulates part of a slower CPU and places no 8 GB memory limit on the browser.
- With 100 asset IDs using the same video and 100 effect instances on a single track, Low retained four decoders. Rapid seeks settled, playback crossed cuts and New Project unloaded the decoders. Active layers are protected from eviction.
- On a synthetic 1080p video, eight warm decoder seeks gave an upper-middle time of 109.4 ms for the source and 44.7 ms for the 854×480 proxy. Audio and export still used the original. Proxies are session-only with a 256 MiB compressed cache limit.
- A 6-second 720p edit with three video cuts, three animated titles and keyed blur exported in 6.51 seconds. All six clips and twelve blur keys survived save and reopen. The output decoded with the pinned FFmpeg. A separate test verified the first frame of an In/Out export using a single green marker frame. Earlier MP4 output began red and WebM began black. Both now begin green.
- The pinned FFmpeg rejected three fragmented MP4s with empty terminal runs during compatibility checks. FFmpeg 7.1.5 decoded all nine inspected files. Use WebM when a legacy reader rejects a browser MP4. Long-session sync, 4K and background recording remain unverified.
- A 15 fps cap yielded 13 2D preview submissions and eight 3D draws in separate one-second intervals in an isolated run. Under load the 3D count fell to six. The 3D export tests covered landscape and portrait, guide removal, cancellation and teardown. Real-time capture can drop frames under load.
- The cutout workflow now uses a separate track, preserves the crop's size and fills the vacated area after moving it. The flat-background test checks the old outline directly. The smart fill samples surrounding colors and is unsuitable for reconstructing complex backgrounds.

## Reproduce

Use Node 24, the lockfile dependencies and a fresh Vite process. Some older QA scripts write evidence into their default repository paths. The checks below use temporary output paths or ignored test directories.

```sh
npm run typecheck
npm run lint
npm run build
REPORT_PATH=/tmp/omniframe-budget.json node qa/bundle-budget-e2e.mjs
node qa/sculpt-benchmark.mjs
node --expose-gc qa/omni-project-benchmark.mjs unique
node --expose-gc qa/omni-project-benchmark.mjs repeated
npm run dev -- --port 5173 --strictPort
```

In a second shell, run browser checks sequentially to reduce contention.

```sh
export URL='http://127.0.0.1:5173/#studio'
CPU_RATE=4 node qa/preview-isolation-e2e.mjs
node qa/timeline-performance-e2e.mjs
node qa/omni-cutout-e2e.mjs
node qa/adjustments-lut-e2e.mjs
node qa/media-proxy-e2e.mjs
OUT=/tmp/omni-stress node qa/stress-revisit-e2e.mjs
OUT=/tmp/omni-preview node qa/preview-performance-e2e.mjs
OUT=/tmp/omni-sculpt node qa/sculpt-e2e.mjs
OUT=/tmp/omni-first-frame node qa/export-first-frame-e2e.mjs
OUT=/tmp/omni-edit node qa/edit-speed-review-e2e.mjs
```
