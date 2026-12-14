# Editor layout, color and playback checks

## Editing on a laptop

Start in **Settings → Playback & Performance → Laptop**. On a 1920 × 1080 timeline this uses an 854 × 480 preview and a 30 fps ceiling. It skips decoding filmstrips and prefers prepared proxies. Use **Prepare selected** for a clip that seeks slowly. The switch persists across restarts. Prepared copies last for the session. The Fast profile reduces the preview to 426 × 240. For expensive stacks try the 15 fps ceiling. The **Full** resolution button keeps your frame limit, whereas the **Full Quality** profile selects 60 fps, original media and filmstrips.

The preview readout shows canvas dimensions, the last render time and, during playback, frames presented per second. A frame waiting on media is excluded from the presentation count. Repeated images still count when the compositor draws them. A ceiling cannot guarantee playback speed. Export takes original media at sequence resolution and the recording clock temporarily supersedes the preview ceiling.

### Trying the new effects

Select a clip, open **Effects** and search for **RGB Levels** or **Split Toning**. Click a tile to audition. Use **On clip** to attach an editable effect across the selected video, image or compound clip. The default **New layer** creates a two-second adjustment starting at the playhead. Use **+** or double-click to add. The inspector supports keyframes. Levels offers Clean Contrast, Matte Print and Lift Midtones. Split Toning offers Teal & Amber, Violet & Rose and Bronze & Ice.

### Interface checks

- At 1366 × 768, the tool rail keeps search and categories visible. The toolbar uses two rows for transport, range, editing, zoom and audio controls. Narrow panels page through complete groups. Tests covered keyboard focus, marker editing, meter pause and resume, and redocking.
- At 1024 and 390 pixels wide the side panels use drawers. Opening one closes the other. Resizing within drawer mode keeps the active tool open. Six transform controls align in the inspector, with a stacked layout for 220-pixel panels.
- The settings regression checks for content overflow at 1024, 768, 390 and 320 pixels. It follows a search result to the filmstrip checkbox and verifies saved quality, frame limit, proxy and filmstrip choices after reload.

## Verification

The shared Linux host ran the project's pinned headless Chromium and FFmpeg. Browser tests used software graphics. The playback test exposed four logical processors to Chromium, with no CPU time multiplier and no 8 GB system memory limit. The [reference review](EDITING_REFERENCES_20261213.md) links Adobe, Resolve and Blender documentation and demonstration videos. Only OmniFrame ran here. These measurements do not show how an HP laptop or another editor will perform.

### Measured playback and export

The 960 × 540 MDN flower video played with RGB Levels and Split Toning on separate adjustment layers. Each measurement started at 0.35 s and lasted about 1.6 s. The table divides presented canvas frames by wall time. It includes the initial run and two repeats after the other browser checks stopped. The last column is a separate diagnostic with Chromium GPU compositing disabled. Both configurations use software graphics on this host.

| Preview | Canvas | Ceiling | Standard Chromium with SwiftShader, three runs | GPU compositing disabled, one run |
| --- | --- | ---: | ---: | ---: |
| Full, manual limit | 960 × 540 | 15 fps | 7.1–8.5 fps | 15.4 fps |
| Balanced | 960 × 540 | 30 fps | 10.1–10.4 fps | 28.2 fps |
| Laptop | 854 × 480 | 30 fps | 8.5–9.3 fps | 30.2 fps |
| Fast | 426 × 240 | 30 fps | 10.9–12.8 fps | 30.2 fps |

Counting the first draw can put a short sample fractionally above the limit. Before changing the Low and Medium canvas contexts, a single run measured 12.4 fps on Laptop and 12.9 fps on Fast. The later runs did not show a graded-video speedup. In the separate 15 fps scheduling test, the updated canvases preserved the WebGL scene across quality changes. The test counted 15 program frames and 16 active 3D renders in approximately one second. The paused program redrew four times.

The two-second graded exports retained 960 × 540 and contained 9, 7 and 9 decoded frames. The separate diagnostic contained 33. All had increasing presentation timestamps. The recording path uses a real-time MediaRecorder, so a busy renderer can leave long gaps. In six additional 640 × 360 reliability tests, FFmpeg 7.1.5 decoded all three MP4s and three WebMs with increasing timestamps. The older project FFmpeg rejected the third MP4 header. Prefer WebM for that reader.

On a separate synthetic 1080p source, eight warm decoder seeks had a sample median of 95.45 ms on originals and 24.00 ms on prepared 854 × 480 proxies. This uses the mean of the two middle samples. The raw report uses the upper middle sample for its p50 field. Neither includes UI and compositing latency.

### Effect and project coverage

- All six presets passed headless rendering tests. A 960 × 540 Node run measured medians of 1.31 ms for Levels, 6.29 ms for Split Toning and 7.26 ms combined. These isolate the pixel math from source decoding and compositing. See the [full effect sweep](EFFECT_BENCHMARK.md) for output classification and scope.
- A Chromium test sampled black, white and two gray patches through preview, cancellation, insertion on a clip, undo, adjustment layers, animated parameters, project save and reopen. It decoded a native WebM and checked the endpoint levels and the cool and warm tints.
- The Studio Looks check verified 1,152 distinct IDs, parameter sets and pixel signatures on the fixture. It exercised favorites, preview, applying an effect to a clip, undo and redo, project reopening and video download.
- Proxy checks covered preparation, original audio, export from originals, cancellation, failures and project replacement. The filmstrip unit test disabled and re-enabled decoding while a seek and a queued job were outstanding.
- Sculpt tests covered pointer strokes, pressure, brush modifiers, undo and redo, project and OBJ round trips, geometry in video and 390/768-pixel layouts. The 3D export test checked 1280 × 720 and 720 × 1280 output with no editor guides.
- The sculpt benchmark verified matching vertex arrays after 256 dabs on each of five primitives. For the last 32 dabs, incremental updates measured 0.112–0.474 ms versus 1.236–5.765 ms replaying the stroke history, using the upper middle sample for each shape. These timings exclude picking, drawing and display.
- The production startup check passed all 15 assertions. It measured 432 KiB transferred and 1519 KiB decoded against 480 KiB and 1638 KiB limits. Vite still warns about large chunks. The source scanner reported 281 nonblocking findings and no high-severity failures.

## Reproduction

Run the tests from the repository root with Vite serving the editor. The performance test uses the checked-in cinematic WebM by default and accepts a local path via `FIXTURE`. The [source list](EDITING_REFERENCES_20261213.md) includes the MDN and Blender video links and checksums. Use `OUT` to select a directory for screenshots, metrics and the native export.

```sh
npm run lint
npm run typecheck
npm run build
node qa/preview-performance-unit.mjs
node qa/project-jobs-unit.mjs
node qa/export-frame-budget-unit.mjs
node qa/finishing-grade-unit.mjs
node qa/sculpt-benchmark.mjs
node qa/preview-performance-e2e.mjs
node qa/sidebar-layout-e2e.mjs
node qa/finishing-grade-e2e.mjs
OUT=/tmp/omni-video node qa/performance-settings-e2e.mjs
SOFTWARE_COMPOSITING=1 OUT=/tmp/omni-software node qa/performance-settings-e2e.mjs
SOFTWARE_COMPOSITING=1 OUT=/tmp/omni-3d node qa/preview-performance-e2e.mjs
REPORT_PATH=/tmp/omni-budget.json node qa/bundle-budget-e2e.mjs
```
