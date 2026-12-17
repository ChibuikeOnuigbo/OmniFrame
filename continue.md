## Cycle 46 — Longer exports and audio continuity (17 December 2026)

See [fixed-rate export and desktop checks](reports/LONG_EXPORTS_20261217.md). Use the existing branch. Keep private projects, samples, installers and captures outside Git.

1. Test a full movie over 192 MiB with the operating system file picker on hardware. Check the target 8 GB HP under sustained playback and export. The two-core production run measured a small 320 × 180 test with five stereo tracks.
2. Check a cross-version upgrade with existing projects and settings, a physical pen and Windows without Python. Verify direct-save support in each desktop webview before relying on it.
3. Revisit the restricted tutorial folder when access is available. Keep reviewed footage, demonstrations and replicated edits distinct. Full competitor coverage remains open.

## Cycle 45 — Desktop verification and two-core tests (17 December 2026)

See [desktop results](reports/DESKTOP_CHECKS_20261217.md). Keep installers, private media, projects and captures outside Git. The example pack includes the version of Halo saved in Camera View.

1. Profile the target 8 GB HP while editing 1080p footage, preparing previews, playing back and exporting. The two-CPU run used software graphics and a larger host. Also test a physical pen and a machine without H.264 support.
2. Verify an upgrade between two different released versions and preservation of user projects and settings. The current Windows installer is unsigned. Confirm fallback inside an installed Windows release without Python. The Linux test build and simulated browser checks passed.
3. For longer fixed-rate exports, bound the audio working set, stream media where available and verify partial packets and cancellation. Keep live recording available for large timelines and retimed audio.
4. The restricted tutorial folder still requires access. Keep a record of source access, actual footage reviewed and reproduced edits separately. Complete competitor coverage remains open.

## Cycle 44 — Fixed-rate MP4 and sound sync (17 December 2026)

See [export verification](reports/FIXED_MP4_20261217.md). Keep the sample projects, media, screenshots, profiling data, binaries and installers outside Git. Retain the live recording option for long timelines and unsupported audio edits.

1. Check the unsigned NSIS installer and fixed-rate MP4 in Windows WebView2. Measure peak memory, playback and encoder behavior on the target 8 GB laptop and test devices without an H.264 encoder.
2. For longer fixed-rate ranges, investigate streaming the container and mixing audio in bounded sections. Keep packet timestamps monotonic and preserve project cancellation and transport ownership. Check duration rounding for partial final audio packets and fractional frame rates.
3. Additional tutorial coverage still depends on access to the restricted Drive folder and usable video sources. Keep source review, viewing and reproduction separate.

## Cycle 43 — Grab and volume sculpting (17 December 2026)

See [the sculpt report](reports/SCULPT_BRUSHES_20261217.md). Keep Corazon, the walkthrough, test captures, downloaded media and both packages outside Git. The three new brushes support the five primitives. Preserve the 256-sample guard and project validation when extending the mesh formats.

1. Check pen pressure on a physical tablet. Profile full frame time and memory on an 8 GB laptop with video behind a dense sculpt. Test version compatibility and Windows install, launch, upgrade and removal on a Windows host.
2. Investigate slow real-time capture on software graphics. Compare a matched fixed-rate render for the six 3D transition cases, using distinct decoded frames and audio sync as acceptance criteria.
3. Further tutorial review depends on access to the supplied sign-in-only folder and a usable video source. Keep source review, watched footage and actual workflow verification distinct.

## Cycle 42 — Multiple playback sections (16 December 2026)

See [multiple section verification](reports/PREVIEW_SECTIONS_20261216.md). Keep the private projects, footage, screen guide, installers, app profiles and QA images outside Git.

1. Profile real memory consumption on the target HP during replacement and restore. The committed set is bounded. A candidate render and pending storage work also use temporary space. Test two tabs saving the same file under disk pressure and assess the cost of rewriting one complete record per version.
2. Investigate selective invalidation for edits outside cached intervals. Preserve conservative invalidation when layer timing, scene selection, animated models, masks or speed curves might change the output. Verify full Windows install, WebView2 playback, upgrade and removal on hardware.
3. Continue validating independent 3D object animation, retiming and sculpting against accessible lessons. The supplied Drive tutorial folder still requires sign-in. Keep comparison claims limited to tested workflows.

## Cycle 41 — Saved playback previews (16 December 2026)

See [saved preview verification](reports/SAVED_PREVIEWS_20261216.md). Keep private projects, guide, QA captures, app profiles and installers outside Git.

1. Profile longer videos, repeated saves, cross-tab writes, low disk space and memory pressure on the target HP. The cache currently holds one range per verified file version. Bump its format prefix if the rendering rules change.
2. Verify the unsigned Windows installer, WebView2 storage cleanup, playback, audio, inference, upgrades and uninstall on a clean Windows system. The Linux package tests used an extracted payload with a staged runtime.
3. Continue with animated 3D scenes, nested retiming and accessible lesson references. The requested tutorial folder requires sign-in. Current workflow tests cover specific editing tasks and establish no general commercial editor parity.

## Cycle 40 — Camera previews and marked ranges (16 December 2026)

See [camera preview tests and reproduction](reports/CAMERA_PREVIEW_20261216.md). Keep the private examples, captioned screen recording, installers and test archive outside Git.

1. One preview range lives in the current tab or desktop window. Profile long projects, cold seeks, multiple ranges and storage pressure before extending the 60-second and 96 MiB caps. Check file lifetime, invalidation after source replacement and cleanup if adding persistent local previews.
2. Test Camera View on the actual HP with hardware graphics. Verify Windows installation, playback, audio, inference, upgrade and removal. Extracted Linux WebKit passed the preview workflow. The Windows package is unsigned and passed static and resource checks on Linux.
3. Continue validating animated models, independent objects, difficult optical flow and audio retiming. The supplied tutorial folder still requires sign-in. Keep commercial feature comparisons scoped to specific verified tasks.

## Cycle 39 — Layer depth and 3D playback (16 December 2026)

Read [camera depth and 3D playback](reports/TRACK_DEPTH_20261216.md). Keep the private *Aphelion* project, media, checks and installers outside Git.

1. Test raised tracks with moving video, compound clips, animated masks, transitions, transparent meshes and longer scrubs on the HP. Measure peak memory at 1080p and 4K. Cross-depth adjustments, more blend modes and independent object animation still need work.
2. Run the packaged Windows app on a clean system with WebView2. Check installation, upgrade, uninstall, audio, model inference and saved camera playback. The unsigned Windows package passed payload checks on Linux. The Debian app ran from an extracted package with a staged runtime and virtual display.
3. The extended preview cache, compound and 15 speed curve export checks passed this cycle. Confirm audible nonlinear retiming in nested sequences and evaluate interpolation errors on difficult footage. Check the stopped playhead at the exclusive end of a sequence when reviewing desktop captures.
4. The requested tutorial folder returned a sign-in page. Do not count documentation, shared assets or generated search links as watched lessons. Validate further workflows against accessible examples before claiming feature parity.

## Cycle 38 — Slow motion and preview timing (16 December 2026)

Read [slow motion and preview timing](reports/SLOW_MOTION_20261216.md). Keep the private footage, example projects, archives and installers outside Git.

1. Profile occlusion, camera flashes, repeated textures and thin lines at 720p and above. Five of the 18 validation clips had lower average error with blending. Keep both methods. Test transparent clips and longer jobs before expanding the current source and size limits.
2. Run the extended cache test with `PREVIEW_STRESS=1` and the speed-curve and compound suites after playback changes. Check audible retiming in nested sequences. Fixed-rate export of arbitrary nonlinear audio still needs a matching audio renderer. Measure drift and memory pressure on the actual HP.
3. Verify clean Windows installation with WebView2, upgrade, uninstall and actual sidecar processing. Retest Linux with audio and GPU acceleration and check macOS separately. Current Linux verification launches the extracted package with a staged runtime.
4. The tutorial folder still needs viewer access. Sampled clips and documentation cannot establish full lesson coverage or commercial editor parity. Continue the depth, multiple object and GLB animation work described in Cycle 37.

## Cycle 37 — Camera animation and local GLB import (16 December 2026)

See [camera and import workflow](reports/CAMERA_WORKFLOW_20261216.md). Project framing, animated camera export and the first embedded GLB take now work. Keep private source files and demo exports outside Git.

1. Check models with multiple animation tracks and morphs. The current viewer plays the first usable take on the project clock and fits the final pose. Add take selection and editable timing before claiming broader animation support. Check simultaneous objects, depth interaction and foreground mattes separately.
2. Repeat the unsigned NSIS installation on Windows with WebView2 and check live playback on the 8 GB HP. Verify a clean Debian installation with sound and an accelerated WebGL context. Test macOS separately.
3. The direct tutorial folder still needs viewer access. Three supplied GLBs and their demonstration support a narrower title test. Source notes and sampled clips do not establish full tutorial coverage. Optical-flow retiming and the long-GOP cache comparison from Cycle 36 remain open.
4. Keep running `qa/glb-animation-e2e.mjs`, `qa/camera-path-e2e.mjs` and `qa/scene-offline-e2e.mjs` after viewer changes. The animated fixture intentionally uses the same name for the file and a child node.

## Cycle 36 — Playback cache, fixed-rate video and Linux packaging (16 December 2026)

See [the workflow tests](reports/PLAYBACK_WORKFLOW_20261216.md) for evidence, limits and sources. The project and source media are private deliverables outside the repository.

1. Repeat the Debian package checks on a clean installation with audio hardware. Test the unsigned NSIS build on Windows with WebView2 and repeat on the 8 GB HP. Verify macOS separately. Use `qa/desktop-sidecar-inference.py --resources` to compare each extracted payload to its source.
2. Compare live and cached playback on long-GOP video with a large image, an animated matte and retimed audio. The cache holds one interval in memory. Fixed WebM currently rejects audible speed curves and retimed compounds.
3. The direct tutorial folder requested Google sign-in. Use viewer-authorized sources for a lesson-by-lesson review. The supplied playbook and selected clips supported a partial workflow study. Verify depth interaction and motion interpolation separately before making any parity claim.
4. Offline 3D exports now use an explicit frame clock and a fixed view. Save and restore viewport framing with the project, then test keyframed camera movement, imported meshes and depth interactions. Recheck `qa/scene-offline-e2e.mjs` after animation and export changes.

## Cycle 35 — Flash effects and offline frame export (15 December 2026)

See [workflow and reproduction](reports/FLASH_WORKFLOW_20261215.md), [cut model evaluation](docs/OMNI_CUTS.md) and [local model setup](docs/U2NETP.md).

1. Verify [native packaging](docs/DESKTOP.md) on each target. This runner lacks GTK and WebKit development packages. Downloaded U²-NetP is optional and ignored by Git. A local build can include it, so check redistribution rights before shipping a build made after installation.
2. Repeat the sequence checks on the 8 GB HP, including VFR, slow motion, mixed rates, long GOPs and 60/120 fps source files. The WebM rounding regression covers Chromium at 24 fps. Use short In/Out ranges to stay under the 256 MB frame ZIP limit. Real-time recording under load still needs measurement.
3. Collect more labeled footage for hard cuts and review the two misses. Keep held-out tests separate from training. Review the transparent and unchanged catalog probes at multiple sizes and times. The source scanner found 270 nonblocking items.

## Cycle 34 — Timeline shortcuts, captions and still export (14 December 2026)

Read [the behavior and test notes](reports/FEATURES.md). Use a fresh Vite server with `URL=http://127.0.0.1:5173/#studio` for the new browser tests. The clock, media, caption and paste tests each exercise the running Studio.

1. Measure playback, scrolling and peak memory on the 8 GB HP with long media and mixed audio tracks. The waveform regression counts mounted bars in cloud Chromium. Verify pointer and touch operation on physical hardware.
2. Test very large stills, uploaded fonts and long captions across native desktop targets. Subtitle files currently exchange text and timestamps only. Import accepts up to 1,000 cues per file. Both PNG export sizes use the still-only menu.
3. Continue the effect sample review in Cycle 33. The latest source scan has 270 nonblocking findings, including 162 color literals. Check each use before changing intentional canvas or theme colors.

## Cycle 33 — Editor labels and panel layout (14 December 2026)

See the [UI changes](reports/FEATURES.md) and [updated effect sweep](reports/EFFECT_BENCHMARK.md). Run `qa/quiet-panels-e2e.mjs` with `URL` pointing at a fresh Vite server on `/#studio`.

1. Verify the narrow layouts on a touch display and measure Fast and Laptop playback with local footage on the 8 GB HP. Chromium viewport simulations and a mocked Tauri bridge leave native desktop behavior unverified.
2. Check transparent and unchanged effect samples across multiple times and larger frames before interpreting the tiny fixture results as visual defects. The latest 305,017-ID sweep supersedes item 2 below.
3. The source scanner reported 271 nonblocking findings. Review them individually before removing more code or historical files.

## Cycle 32 — Studio, effects and transitions (2026-12-13)

Read the [workflow checks](reports/STUDIO_POLISH_20261213.md) and [research](reports/TRANSITION_RESEARCH_20261213.md). Use a fresh Vite server and wait for the Studio scene before driving the store. In a limited cloud environment, run recording tests individually after builds finish.

1. Profile both detail effects at 1080p on the 8 GB HP. Test the Laptop and Fast profiles with the same footage. Follow up on frame drops under contention and the earlier empty recording. Validate encoded frames and A/V sync before changing the clock.
2. The full catalog timing sweep predates both detail filters. Run the updated driver for the next complete baseline. Keep the image checks distinct from full-motion acceptance.
3. Triage the source scanner's 279 nonblocking findings. Historical references need classification before deleting any more files. Preserve source footage and cached frames without recoverable originals.

## Cycle 31 — settings, color and responsive editing (2026-12-13)

The [editor checks](reports/EDITOR_CHECKS_20261213.md) document the Laptop preset, preview measurements and regression commands. The [reference review](reports/EDITING_REFERENCES_20261213.md) lists media sources, sampled demonstrations and checksums. The [updated sweep](reports/EFFECT_BENCHMARK.md) covers 305,015 IDs with the six new color presets. Use a fresh Vite server when measuring across edits.

1. On the HP, compare Laptop, Fast and prepared proxies with the same original media. Record sustained playback, A/V sync, memory and seek time. Browser graphics settings materially affected the cloud measurements.
2. Check full-size export under load. MediaRecorder can omit frames in real time even when the first frame, duration and resolution are correct. Test a fixed-step export path against the same decoded frames before changing recording behavior.
3. Recheck slow and transparent effects at project dimensions. Review the 281 nonblocking scan findings and large Vite chunks. Preserve the cached frames without verified source files.

## Cycle 30 — performance and editing follow-up (2026-12-13)

The [review and reproduction steps](reports/PERFORMANCE_REVIEW_20261213.md) cover changes tested against `2710eb4e`. The In/Out first-frame bug from Cycle 29 is covered by `qa/export-first-frame-e2e.mjs`. For tests importing Vite modules by URL, start a fresh server so a prior hot reload cannot leave two module instances.

Remaining work, in order of impact for the 8 GB Windows laptop

1. Measure on the actual CPU and GPU using the same footage with originals and proxies. The shared Linux host only simulated a four-thread browser and CPU throttling. Test sustained A/V sync, 4K and background export. Legacy FFmpeg still rejects some fragmented browser MP4s with empty final runs. The modern decoder accepted all nine samples.
2. Profile the 46 sampled effects over 33.33 ms at 960×540. Recheck tiny-frame transparent variants with realistic compositions. The [all-ID sweep](reports/EFFECT_BENCHMARK.md) measured one synthetic frame per ID. Full-motion acceptance and parity with commercial tools remain separate.
3. Review 3D frame drops on low-end hardware. Sculpting covers five primitives with a 256-dab bound. A Smooth stroke needs the new reader. Still cutouts use one rectangular patch per source. Test animated or complex transformed layers separately.
4. Keep the remaining 937 cached source frames until the originals can be verified. The production build still warns about large chunks and the scanner lists 281 nonblocking findings. No branch or history rewrite was performed.

## Cycle 29 — export cleanup under API failures (2026-11-27)

Reproduced encoder stop throwing during Cancel: playback remained active, quality
stayed Full and speed stayed 1; the cleanup error replaced AbortError. Cleanup now
attempts all track/audio/3D releases and restores the originating project's state
independently. Original errors survive secondary cleanup failures. Replacement
projects retain their own settings. Audio cleanup is idempotent; failed audio
connection/track attachment now releases the allocated destination stream.

Nine injected browser fault cases pass, as do 51 unit scripts, stereo audio checks,
six native MP4/WebM decode checks and clean landscape/portrait 3D exports. Evidence:
qa-output/export-cleanup/ and reports/EXPORT_CLEANUP_REVIEW_20261127.md.
No new performance or rating increase claimed. Remaining: first-frame readiness,
long/background export and A/V drift, real GPU/4K load, older MP4 decoder
compatibility, complex scene coverage and unvalidated native platforms. Next pass:
measure first-frame correctness using different starting/target footage and a
nonzero export range; preserve existing source clocks and project ownership.

## Cycle 28 — clean sequence-sized 3D output and paced rendering (2026-11-27)

3D exports now use the live scene with a separate sequence-aspect camera/output
renderer, excluding editor guides and viewport padding. Working viewport pixels
are preserved; cancellation/unmount release the export renderer. 30 fps recording
budgets avoid redundant renders/copies and catch-up bursts. Isolated median scene
copies fell 79→62 (~22%); viewport step 68→60. Recorded frame counts improved, but
wall time stayed ~2.3 s and long tasks remain. No whole-app/competitor speed claim.

50 units, 14 browser smoke flows, native landscape/portrait exports, export fault
recovery, 100-clip revisit/reset, audio and proxy checks pass. Static/build gates
pass with 278 nonblocking hints and large chunk warning. Detailed evidence/ratings:
reports/CLEAN_3D_AND_SPEED_REVIEW_20261127.md. 3D/2.5D rises provisionally to 6/10;
overall tested browser editor remains 6/10. Native apps/AI/security not rated.

Remaining: temporary renderer memory/context pressure, sustained GPU/4K and A/V,
older-decoder MP4 compatibility, first-frame/long/background recording, advanced
multi-object/plane and camera persistence. Next measure realistic sustained work
and expand scene coverage without duplicating renderer semantics.

## Cycle 27 — deterministic 3D poses and short-export endpoints (2026-11-27)

Playback/rewind changed automatic 3D poses; timeline-derived rotation now restores
identical pixels. Keyed seeks, isolated moving video plane, 256-dab sphere limit,
and projected X/Y title animation pass. Final Low/Full samples submitted 85/75
renders over ~2.55 s; these are not displayed FPS. Native 3D and XY WebM exports
decode. Fixed export using the five-second editing floor: short WebM outputs now
measure ~2.12–2.15 s, while explicit 4 s range remains 4.052 s. Earlier two-second
export wording was inaccurate and is corrected. Full details: reports/THREE_RENDER_REVIEW_20261127.md.

48 units/14 browser flows after pose fix; targeted endpoint/failure tests, 15 source
clock renders and final static/build gates pass. Three new MP4s fail old pinned
parser but decode with FFmpeg 7.1.5. Remaining: guide-free sequence-sized 3D export
(current viewport capture includes guides/padding), multi-object/plane depth,
large scenes, actual GPU/display timing, A/V sync and native-platform coverage.
Next implement/test clean 3D rendering without changing preview camera behavior.
Provisional tested 3D/2.5D capability: 5/10; no competitor superiority claim.

## Cycle 26 — export ownership, cancellation and failure recovery (2026-11-27)

Added Cancel and explicit WebM export. Concurrent requests, recorder errors,
interrupted playback, empty data and premature stop now reject; cleanup restores
settings unless a replacement project owns them. Progress panel now portals above
the inspector after a real click test reproduced interception. Six final native
MP4/WebM exports decode with pinned FFmpeg. Failure/replacement/UI checks, 48 units,
14 browser flows and static/build gates pass. See reports/EXPORT_RELIABILITY_20261127.md.

The retained old MP4 decodes with supplemental FFmpeg 7.1.5 (H.264/Opus, 6.1322 s),
so corruption is unproven; older-decoder/container compatibility remains open.
Remaining: long-duration/finalization-timeout fault tests, background suspension,
A/V drift, first-frame synchronization, native platforms and external players.
Next inspect fragment/audio metadata with old/new decoders, then sustained A/V
exports. Source lint retains 278 nonblocking findings and the large bundle warning.

## Cycle 25 — decoder-ready paused preview scheduling (2026-11-27)

Active decoder seek/load completion now invalidates the paused preview for the
next animation frame, avoiding the 250 ms heartbeat wait. Inactive/sample events
are ignored; disposal removes listeners. Eight-seek median ready-to-canvas delay
fell from 159.9 ms to 23.1 ms (repeat 14.9 ms); idle stayed at four commits/1.1 s.
48 units, 14 browser flows, 15 source-clock renders, static/build gates and 100-clip
revisit/reset pass. Native edit export/reopen/decode passed on retry; first MP4 header failure remains unresolved.
Preview guides are grouped, fit tick removed, and exact 1% zoom entry added. Detailed evidence and
scope: reports/SEEK_READY_REVIEW_20261127.md. Overall speed remains provisional 6/10.

Remaining: actual presentation, varied cold long-GOP decoding, sustained A/V sync,
GPU/4K/native desktop and competitor checks. 277 source-scan hints and large build
chunk remain. Next reproduce the retained MP4 header failure, then profile cold decode/proxy readiness; preserve complete-frame
commits and idle limits. Do not generalize this fixture to lag-free editing.

## Cycle 24 — repeated edit/export speed review (2026-11-26)

Created a six-second 720p edit and portable project; repeated Low/Full samples,
validated native export decoding and project reopening. Repeated 100-clip seek,
eviction and reset stress passed. Fixed QA's insufficient screenshot wait:
300 ms showed a stale title; decoder-ready wait measured 444 ms and the settled
preview was correct. Final export took 6.135 s; speed remains provisional 6/10.
Production code unchanged. Syntax, whitespace and source lint checks pass;
277 nonblocking source-scan hints remain. See reports/EDIT_SPEED_REVIEW_20261126.md.

Remaining: precise displayed-frame latency, varied real sources, sustained A/V
sync, GPU/4K/native desktop and competitor comparisons. Next profile decoder seek
and canvas commit separately; test long-GOP media and avoid fixed-sleep screenshots.

## Cycle 23 — revisit, boundary and audio regression tests (2026-11-26)

Four targeted browser scripts passed: 100-clip eviction/reload and rapid seeks,
clip-boundary transport/reset, stereo audio detach/reconnect, filmstrip/compound
previews and live MCP (the boundary/reset checks are in the revisit script).
Added real audio silence/reconnection assertions. No new application defect was
reproduced; production code is unchanged. Details: reports/STRESS_REVISIT_20261126.md.

Remaining: unique-footage import, sustained audible boundary continuity, displayed
frame/seek latency and 4K/GPU behavior are not established. Next measure actual
presented frames and A/V drift with diverse long-GOP sources. Do not promote
short automated waits or transport-clock advancement to lag-free playback claims.

## Cycle 22 — 100-video decoder stress (2026-11-26)

Tested 100 assets/100 sequential clips with blur and 100 catalog instances, then
ten overlapping video tracks. Assets have distinct IDs/blob URLs but reuse one
Pexels fixture. Retained video elements fell from 107 to 24 after bounding inactive
playback caches; the latter includes 16 playback and eight thumbnail decoders.
Active composition layers are never evicted; released sources and audio nodes
are unloaded/disconnected. Tests initially conflated sampling/playback pools;
corrected selectors separate them. Seek p95 remained about 599 ms: no speedup claim.

48 units, 14 browser smoke flows, targeted stress test, typecheck, lint and build
pass. Raw evidence and limitations: reports/STRESS_100_20261126.md.
Remaining: unique large footage imports, sustained A/V sync, 100 simultaneous
layers, precise presented-frame/seek latency, 4K/GPU/native desktop benchmarks.
Next test decoder eviction/reload at transitions and measure seek-to-present
before claiming smoothness. Existing source findings and build warnings remain.

## Cycle 21 — proxy decoding and error ownership (2026-11-25)

Hardened proxy cancellation, missing canvas context and interval drawing errors;
completion now stops source playback and interval work once. Real browser tests
verify proxy decode dimensions, original audio, original-source export, immediate
cancel, clear-during-preparation and injected drawing failure cleanup. Eight warm
decoder seeks on a synthetic 1080p source reported upper-middle 120.6 ms original
versus 36 ms proxy. This does not measure whole-editor or real-camera performance.
47 units, 14 browser smoke flows, expanded proxy checks and static/build gates pass.
Details and raw-sample scope: reports/PROXY_REVIEW_20261125.md. Two development
hot-module duplicate-store test failures were resolved by restarting Vite.

Remaining: real footage/long GOP, sustained audio sync, frame-time distributions,
layered 4K rendering and queue-wide cancel/clear need further testing. Next run
matched camera-footage playback and seek-to-present tests, then fix measured
bottlenecks. Appearance/MCP ratings remain 6/10 and 7/10; overall speed unrated.

## Cycle 20 — paused 3D render budget (2026-11-25)

Avoided repeated GPU submission for unchanged paused 3D frames while retaining
camera, geometry, settings and source-refresh invalidation. Measured eight idle
redraws in two seconds, following the intentional 2D 4 Hz decode refresh. Tested
actual grid/camera updates and preserved sculpt/export/persistence regressions.
47 unit scripts, 14 browser flows, targeted idle checks, typecheck, lint and build
pass. Reviewed the desktop screenshot and proxy implementation. Details, measured
limits and ratings: reports/SPEED_REVIEW_20261125.md.

Remaining: no source/proxy seek benchmark, representative 4K workload or native
GPU comparison yet; speed remains unrated. Appearance remains 6/10, MCP 7/10.
Next run matched original/proxy playback and seek tests with frame-time percentiles,
long tasks and audio sync; harden proxy cancellation/cache ownership, then revisit
sequence-resolution 3D capture. Existing 277 lint findings and bundle warnings remain.

## Cycle 19 — camera fit and input ownership (2026-11-25)

Object focus now uses transformed geometry bounds and both camera axes. Narrow
resizes refit a focused object; manual zoom switches to free framing. WASD/QE
movement belongs to the focused viewport, clears on blur, and ignores modifier
chords. A targeted browser test verifies keyboard ownership and scaled-object
margins at 390 px. Its initial image mask included cyan grid lines; visual review
confirmed the object fit and the mask was corrected to isolate neutral highlights.

Verified: 47 unit scripts, 14 browser smoke flows, the additional camera flow,
typecheck, source lint and production build. History inventory rerun. Evidence:
qa-output/camera-review/. Existing media outputs were restored after testing.

Remaining: sequence-resolution 3D capture was explored but not integrated; the
untested render-target prototype was removed. Video still captures the viewport.
Imported sculpting, multi-object preview, native desktop validation, effect easing,
277 source findings and large bundles remain. Next: implement a scoped capture
session with tone/color parity, disposal, context-loss and concurrent-export tests;
then run actual resolution/detail comparisons before claiming export completion.

## 2026-11-25 — persisted primitive sculpting and 3D fixes

Added Raise/Carve/Flatten on five editable primitives, radius/strength, Reset
and collapsible controls. One drag is one Undo step; .omni retains editable
strokes and OBJ exports the same deformed geometry. Fixed missing 3D history,
deleted-object selection, right-drag panning, camera/canvas aspect mismatch and
overlapping viewport controls. Actual browser video export preserves proportions.

Verified: 46 unit scripts, 14 browser smoke flows including live MCP, responsive
workbench and graph/camera/mask checks, typecheck, lint and build. OpenCV decoded
65 distinct frames from the real browser MP4. Screenshots, OBJ and demo:
`qa-output/sculpt/README.md`. Details and limitations: `AUDIT_STATE.md` Cycle 18.

Still open: imported/multi-part sculpting, larger/remeshed geometry, pressure,
brush-outline feedback, narrow-view camera fitting, multi-object scene preview,
sequence-resolution/headless 3D rendering, native effect easing and phase
continuity, competitor benchmarks and native desktop acceptance. The existing
277 lower-severity source findings and bundle warnings were not suppressed.
Next: camera framing/render-target parity and imported-object history ownership,
then native effect easing and motion clocks. This closes the primitive-sculpt
gap only; the older general sculpting claims remain unverified beyond this scope.

## 2026-11-24 — effect-instance trim continuity

Fixed pointer/keyboard trims and overwrite tails pulling completed/future effects
into the remaining clip or restarting surviving keys. Effect intervals now
intersect the remaining parent window; numeric curves and procedural source
offsets retain their timing. Fully removed intervals are restored by Undo, not
by later extending footage. Short-parent range clamping no longer creates an
effect longer than its clip.

New browser proof checks exact preview pixels, Undo/Redo, Save/Open, keyboard
trim and overwrite clocks. Shared headless photo renders match exactly at four
timecodes. Evidence: `qa-output/fx-trim/`; tests: `qa/fx-trim-*`.
Verification: 45 unit scripts, 13 browser smoke flows, all 15 speed curves
(120 pixel comparisons/15 moving exports), typecheck, lint and build pass.

Still open: persisted mesh sculpting is not present in the inspected 3D
object/edit/paint implementation; it needs implementation rather than a blanket
acceptance label. Native effect easing graphs, duration-dependent motion phases,
matched competitor benchmarks and native desktop validation remain open.
Next: design serializable non-destructive sculpt strokes and test mesh changes,
Undo, Save/Open and preview/export before claiming sculpt support.

## 2026-11-24 follow-up — parent controls and motion review

Consolidated eleven angle-only blur cards into Directional Blur settings,
retaining old IDs/favorites and distinct kernels. Added direction shortcuts;
corrected catalog count/ID regressions during testing. Motion graph tests pass
37 assertions; MCP, camera/3D masks, editable Motion Lab, liquify/corner pin and
35 curve families pass. Final gate: 44 unit scripts, typecheck, lint and build passed. Original MCP motion demo and provisional ratings:
`reports/EDITOR_REVIEW_20261124.md`. No competitor speed or all-tutorial claim.

## 2026-11-24 — native effect keyframes and timeline continuity

Native effect clips and clip grades now expose schema-based numeric keyframes
in the Effects inspector: add/remove, previous/next, auto-keyed sliders, freeze
and reset. Stored source clocks preserve curves through cuts, left trims,
keyboard trims, overwrite tails and movement; effect layers can extend beyond
their initial length. Masks and clips above the effect keep their scope.

Fixed inspector focus during section registration, unfinished history gestures
on clip changes, and project saving falsely treating shared split-clip objects
as cycles. Live/headless MCP and project import validate the new animation data.
Templates carry keys/clocks; replacing without effects clears both. Headless
standalone grades now honor masks, including partly opaque edges, and LUTs.

Verified: 43 unit scripts, 13 browser smoke flows, typecheck/lint/build, all 15
source clocks, replacement/template, LUT parity and Alight round trips. Native
keyframes also pass the production-bundle workflow. A six-second shared-engine
MP4 decodes 72 distinct frames; desktop/mobile screenshots and the contact sheet
are in `qa-output/native-effect-keyframes/` and `evidence/screenshots/`.

Next: curve/easing integration for native effect keys; dropped FX-instance
left-trim/overwrite retention; duration-dependent procedural motion clocks;
Bezier Trim Path and broader optional-payload/async-job ownership validation.
The 277 non-high source findings, large bundle and native OS acceptance remain
open. See `AUDIT_STATE.md` Cycle 15. Branch remains
`codex/omniframe-text-crop-gif-providers`; no main merge or environment publish.

## 2026-11-23 — nested effects and reference-driven controls

Effects now browse through groups/subgroups with breadcrumbs and scoped tag
search (for example Blur → Shape Blur → Box). Lazy generated recipes retain
stable IDs and arithmetic paging. Added five shared kernels/eight presets:
Box Blur, Color Hold, Luma Range, Despill and Channel Mixer. Animation mode now
has freehand Trim Path with linear keys, wrap, Undo and project persistence.
A live test exposed and fixed stale offscreen canvas sizes after resizing.

Verification: 41 unit scripts, 12 browser smoke flows, typecheck, lint and build
passed; a shared-renderer MP4 decoded 216 frames. Screenshots, official KDE
package checksums, manual indexes and a capability/gap ledger are in
`research/editor-capabilities/README.md`. No proprietary plugin import, complete
Glaxnimate parity, native OS acceptance or full tutorial-watching claim.

Next: native adjustment keyframe UI with split/extend tests; Bezier trim and
curve integration; optional payload validation and async audio/roto ownership.
The existing 277 non-high lint findings and large bundle remain. See
`AUDIT_STATE.md` Cycle 14. Work stays on `codex/omniframe-text-crop-gif-providers`;
no main merge, PR creation or environment publication.

## 2026-11-16 — validated imports and project-file privacy

Cycle 13 rejects malformed core project data and attempts to overwrite editor
actions before changing the active session. Failed imports release staged media.
Compound cycles/depth and canvas dimensions are bounded; valid compounds reopen.
The memory-only AI API key is excluded from new bundles and ignored on legacy
import. Existing project archives are not rewritten.

Next: project/clip ownership for audio, stem and roto jobs; deeper schemas for
optional effects/animation/rig payloads; deliberate unused-media cleanup and
same-project filmstrip invalidation. Full platform, performance and historical
feature acceptance remains open. Evidence and gates: `AUDIT_STATE.md` Cycle 13.

## 2026-11-16 — project lifecycle audit continuation

Cycle 12 fixes racing project opens, incomplete New Project resets, discarded
media/decoder cleanup and stale Smart Patch/filmstrip work. Real-footage 3D QA
also exposed and fixed primitive controls failing to create persisted geometry
in an empty scene. A fresh 2.5D screenshot is in
`evidence/screenshots/three-d-video-plane-composite.png`.

Continue with malformed .omni field/action validation, then project ownership
for generated audio and roto jobs. Same-project library cleanup, full filmstrip
content invalidation and native desktop/performance acceptance remain open.
See `AUDIT_STATE.md` Cycle 12 for exact evidence, limits and next-pass steps.

## 2026-11-14 — eight-pass adversarial repository audit

Eight audit cycles are recorded in `AUDIT_STATE.md`. Fixes include safe
effect-mask bounds, portable QA roots and server URLs, a scene-test loader,
single-owner timeline shortcuts, and synchronous Demucs model progress. The
repeatable gates passed 35 unit scripts, seven browser flows, typecheck, build
and source lint. The lint report still lists 285 non-high findings and the
build still warns about a large main chunk. See `AUDIT_STATE.md` for exact
remaining work and next-pass instructions.

## 2026-11-14 — bounded 4K feather work

Ordinary effect masks now use a bounded union matte and clear the remainder of
the frame. The same 4K headless sample takes 325–374 ms/frame and about 381 MiB
RSS; seven mask layouts matched prior pixels at 512×384. Inverted masks keep a
full-frame matte. Real-time 4K and browser/GPU timing remain open.
An inverted 4K sample took 501–954 ms/frame; its tint readback remains local.

Temporary effect-mask shape canvases now use only each region's bounds in browser
and headless rendering. The same 4K headless sample now takes 459–645 ms/frame
and about 542 MiB RSS. Four shape cases matched previous pixels at 512×384.
Real-time 4K remains open.

Browser and headless renderers now restrict optional mask tint/offset pixel work
to the affected region. A 3840×2160 headless sample improved from 842–1071 to
690–833 ms/frame, with RSS falling from about 975 to 684 MiB. Three mask cases
matched the previous output pixel for pixel. This is still too slow for real-time
4K; see `docs/EDITOR_FINISHING_GOAL.md`.

## 2026-11-14 — colored effect-mask feather

Effect masks now expose black/white/blue/custom edge color, tint strength and
inward/outward edge bias. Browser and headless rendering share the alpha/tint math;
headless pixel and live control checks passed. This optional path uses canvas
pixel readback; the 4K profile and remaining speed work are in the finishing goal.

## 2026-11-14 — Bezier effect-mask handles

Each custom-mask point now supports editable incoming/outgoing handles with preview
overlays, reset control and shared browser/headless cubic geometry. The mask pixel
check compares the same polygon with and without handles; live drag/reset tested.
See docs/EDITOR_FINISHING_GOAL.md for remaining tasks.

## 2026-11-14 — monitor mask drawing and curve smoothing

Effect masks now support click/drag polygon editing, freehand outlines, quarter-guide
snapping, smooth cubic curves and conversion from a selection. Empty/unfinished
custom masks stay transparent. Browser and headless renderers use the same curved
path calculation. See docs/EDITOR_FINISHING_GOAL.md for acceptance and open work.

## 2026-11-14 — editor finishing goal and View Mask shapes

The working goal and acceptance rules are in docs/EDITOR_FINISHING_GOAL.md. Added
star and hexagon effect masks through shared browser/headless path geometry, plus
text font selection and editable polygon point coordinates. Further handwriting,
interactive mask drawing and physics effects remain open.

## 2026-11-14 — OpenCV acceptance and Draw on

The full onion-skin export test passed with project-local OpenCV: 124 decoded
frames, average luminance 205.42. Animation adds an adjustable freehand path
reveal using the shared browser/headless paint renderer; pixel progression and
live undo checked. Details: docs/ANIMATION_MASK_WORK_20261114.md. Typed
handwriting and advanced requested effects remain open.

## 2026-11-14 — animation entry and effect mask controls

Animation now has a dedicated 2D entry using existing frame drawing, onion skins and
curves, with duplicate/clear cel exposure edits and undo. Effect masks can start with
a chosen shape; Split covers a rotatable half-plane and Outside swaps sides. Shared
browser/headless renderers support it. See docs/ANIMATION_MASK_WORK_20261114.md.
The broader physics, handwriting, hologram and learned-model requests remain open.

## 2026-11-09 — photographic thumbnail correction

Effect catalog subjects now use two bundled Pexels photographs: a portrait for
face/skin/beauty, color, blur and lighting; a car for glitch and other motion.
Idle thumbnails apply shared canvas filters and raster grading before selection.
Motion blur demonstrates shared temporal sample weights on a staged photo pan.
LUT previews use the portrait, including their loading/error fallback, without
category text over the picture. Source URLs, licenses and SHA-256 hashes are in
`public/assets/effect-subjects/credits.json`.

Fixed idle photo restoration after adding an effect or stopping an audition.
Browser coverage includes photo restoration, Gaussian/temporal blur pixel changes,
scrubbing, add/double-click, menus and live MCP. Typecheck and production build
pass. Screenshots: `qa-output/square-preview/{glitch-photos,blur-photos}.png`.
Idle cards are representative stills, not exhaustive temporal/3D effect renders;
active auditions continue to mirror actual project footage. Full catalog visual
acceptance and the earlier outstanding editor tasks remain open.

## 2026-11-09 — square previews, 300K recipes and timeline audit

Square effect/transition cards mirror active program auditions, expose a scrubber,
hover/focus Add and double-click commit. Three reusable local subject images,
themed catalog shortcuts, 300,000 base / 305,000 loaded recipes. Timeline gets
3px raised playhead, marker alignment color, searchable markers, resolved marker
navigation, millisecond ruler and decoded-media scrub pause. Ripple-delete menu
added. Evidence and limits: `docs/SQUARE_EFFECT_BROWSER_20261109.md` and
`ultimate tests/Ultimate_timeline_est.md`. Twenty million numerical clamp cases
are distinct from the browser/render tests; full timeline certification is open.

## 2026-11-08 — movable tilt-shift focus plane

Tilt Shift now has six shared preview/export controls: amount, focus X/Y,
angle, width and feather. The renderer keeps an angled sharp plane over a
blurred field, works in translated clip-isolation canvases and reuses bounded
scratch surfaces instead of allocating three canvases per frame. Forty-eight
curated, editable presets raise the catalog to 150,048 base / 155,048 loaded
while preserving every indexed ID. Catalog search now matches all natural query
tokens across punctuation. Unit and live browser evidence is documented in
`docs/TILT_SHIFT_FOCUS_20261108.md`.

## 2026-11-08 — strict 200-control UI scan

The left dock now uses a reusable keyboard focus fallback, 24px slider/action
targets, explicit pressed semantics and stronger selected/rest/hover border
hierarchies. The Effects collection picker follows the requested three-cell
layout (previous / current collection / next), and its categories use a stable
four-column grid. A live 1600×1000 Chromium audit measured exactly 20 visible,
unclipped controls in each of ten modes and produced **200 PASS / 0 REVIEW /
0 FAIL**, with no page errors. Ten cutout contact sheets and the complete
numbered ledger are in `docs/UI_QUALITY_200_SCAN_20261108.md` and
`qa-output/ui-200/`. The separate two-viewport affordance sweep also reports
zero tiny, unnamed or duplicate-test-id findings.

## 2026-11-08 — 150K indexed effects and working shortcut settings

The Effects browser now has 150,048 base recipes: 10,623 curated/materialized
plus 139,425 stable indexed variations. Loading the separate authored Glitch NG
pack produces 155,048 live recipes. Indexed recipes are reconstructed by page
or ID instead of retained as 139k objects. UI search, categories, collections,
favorites, project application and MCP paging/lookup use the same catalog API.

Settings now exposes 44 configurable commands and Studio actually executes
those saved bindings. Rebind, reload persistence, clearing, exact modifiers,
multi-delete, grouping and export In/Out passed unit/live browser checks.
Details and limits: `docs/EFFECT_CATALOG_150K_20261108.md` and
`qa-output/effect-150k/`. Counts are recipes over shared kernels; do not report
them as 150,048 independent algorithms or full-motion approvals.

## 2026-11-08 — lens bokeh, exact catalog count and source audit

Camera lens bokeh is now a shared browser/headless raster effect with editable
amount, radius, highlight threshold/gain, eight aperture shapes, rotation and
softness. Sixteen real recipes bring the base catalog to 10,575 unique IDs and
the loaded total to 15,575 with the existing 5,000 pack. These are recipe
counts. Numeric controls keyframe and the existing effect-region mask scopes
the result. A live-browser translated-pad bug was found from the screenshot and
fixed; rerun the live UI test after future pixel-grade transform work.

Official blur/animation pages, the MIT LibreCuts release/source and a CC0 Poly
Haven camera candidate are recorded in `docs/LENS_BOKEH_EFFECTS_20261108.md`
and `research/effect-source-audit-20261108.json`. The APK was never executed;
the camera candidate was hash-verified and Blender-rendered but not bundled.
Do not call this a complete scan of every linked product manual or a native
Android/desktop certification.

## 2026-11-07 — Motion Lab 201 original editable templates

The orphaned four-item sequence-template modal is now a reachable Motion Lab with 201 original recipes, 16 categories, 12 keyframe motion families, eight procedural backdrops, search/filtering, media slot mapping and a real editable scene builder. The top-bar/mobile opener, modal stacking, generated SVG background, aspect setting, media fallbacks, styled text layers and Curve Engine keys passed unit and live Chromium checks. Evidence and exact access limits: `docs/MOTION_LAB_20261107.md`, `research/motionvid-public-catalog-scope-20261107.json`, `qa-output/motion-lab/`.

Motionvid public pages reported 201 individual template URLs, but its Terms prohibit scripted scraping/internal endpoints and copying or derivative platform technology. No Motionvid projects or preview assets were bulk-downloaded or committed; no full-preview watch is claimed. The response is an independent OmniFrame catalogue using general motion-design techniques.

## 2026-11-07 — shared Burst/Aura engine, turbulence, liquify and effect regions

Current branch `codex/omniframe-text-crop-gif-providers` now has a shared deterministic action engine: 50 real Burst presets (10 families × 5 tiers), eight bright-pixel aura presets, six FBM/curl/glass turbulence presets and eight parameterized liquify presets. Burst ranges loop with editable speed/cycle/gap, preserve phase across parent splits, and expose `Fit 1×`. Every FX stack row links to the existing multi-region effect mask; the mask scopes the combined clip stack, including raster/action effects and adjustment layers. Effect tabs/cards gained compact icons and asset browsing no longer displays licence acronyms, while attribution metadata remains stored.

Verified: typecheck/build; action, deformation, particle and split-clock units; live Burst catalog/apply/fit/mask/asset-library browser test; required context-menu and live MCP regressions. Evidence and source limits: `docs/ACTION_EFFECTS_20261107.md`, `qa/artifacts/burst-fx-contact-sheet.png`, `qa-output/action-fx/`. Base catalog is now 10,550 recipes and 15,550 after the existing 5,000-recipe lazy pack loads; counts are presets, not unique algorithms. A read-only GitHub API scan recorded ten upscaling, roto, depth and 3D candidates with API-reported code licences; no uncertain or heavyweight model was silently bundled. Rust/Cargo is absent on this runner, so a native Tauri build remains unverified. No new end-to-end YouTube viewing is claimed; retained audit evidence was used.

## 2026-11-01 — 1,152 Studio Looks and effect-library controls

Added 1,152 original shared-engine presets (12 families × 12 palettes × 8 tonal mixes), collection filtering, persistent favorites, explicit reversible previews and visible adjustment-layer actions. All new recipes passed changed-pixel, distinct-fixture-signature and parameter-bound checks; browser apply/undo/redo, bundle round-trip and real video export passed. Base catalog: 10,481; fully loaded with existing glitch pack: 15,481 entries. Counts are recipes, not algorithms or universal perceptual uniqueness. See `docs/STUDIO_LOOKS_20261101.md` and `qa-output/studio-looks-20261101/`. Prior broad editor/model/sculpting/native-platform work remains open.

## 2026-11-01 continuation

Supplied Gold Motion and Toji Motion APKs downloaded and statically identified; resource catalogues and package metadata saved under `research/editor-upgrade-20261031/`. Open-source licensing and Nova identity remain unverified. The preview render budget now covers 3D WebGL draws as well as 2D composition. See `docs/EDITOR_PERFORMANCE_20261031.md`.

## 2026-10-31 — Playback performance, media proxies and stable 3D viewport

Current user request is a broad editor quality/performance upgrade against the uploaded full ledger. Implemented and measured: preview frame budgets, idle render suppression, no preview upscaling, visible render metrics, temporary video proxy preparation with original audio/export preservation, cancellation and memory bounds, stable 3D context across scrubbing/resizing, geometry/material cleanup, and unobstructed 3D tools. Desktop CI now preserves installers and typechecks. General E2E selectors and export-success requirement repaired.

Read `docs/EDITOR_PERFORMANCE_20261031.md` for exact checks, current research and remaining scope. Evidence: `qa-output/performance-20261031/`; fresh Drive listings, uploaded-ledger index, repository searches and sampled reference review: `research/editor-upgrade-20261031/`. Proxies are tab-local realtime WebM, not frame-exact persistent/native proxies. No comparative speed benchmark, new model training, sculpting implementation or native platform certification is claimed. No environment configuration or publication, remote push or PR performed. Continue the open work listed in that report; preserve user media and historical evidence.

# OmniFrame continuation — read every run

## Current source and acceptance

Latest asset-pack increment: `docs/EXTERNAL_TRANSITION_ASSETS_20261031.md`. Five licensed external models (two CRT TVs, payphone, arrow geometry, bullet-shell geometry) and a CC0 cracked-concrete material are acquired and verified. Six new presets are in Device 3D / Object 3D. Runtime GLBs embed their maps; six packed editable Blender sources are in `assets-source/transition-pack/`. Do not confuse the original 35-piece fracture rig with a downloaded simulation. Sketchfab search worked but downloading needs authentication; no protected model was taken from a viewer.

View `evidence_video/asset-transitions/six-asset-reel.mp4` and its manifest. Six actual PreviewEngine/GLB demos each have 49 distinct 30-fps frames and advancing source video; native MP4 export retains sound (RMS 0.06314), with 19 VFR frames in 1.63075 s on software WebGL. Exact endpoints, controls/undo, bundle round-trip and the generic transition API passed. Existing device/glitch/drawing, context-menu and live MCP checks passed; current device catalog is nine models. Current phone/desktop UI screenshots and no-overflow measurements are under the evidence folder's `ui/`.

Latest user instruction authorizes pushing the saved editor changes to a **new branch**, leaving PR creation to the user. Current branch is `codex/omniframe-editor-improvements`. Initial saved commit `807e8f1b` was pushed and verified on GitHub; latest main `d9214115` was merged into this working branch. Do not push/merge main, create the PR, force-push, or publish environment configuration. Earlier local-only statements are superseded. Read `docs/RESUMED_EDITOR_WORK_20261031.md` for current code, actual access tests and remaining work.

The resumed increment fixes shared headless speed-curve source clocks (15 MP4s, 120 exact source-pixel comparisons), live MCP curve/trim/volume validation plus undo/project persistence, and nonzero-start compound timing. A second original word-stack motion study is in `evidence_video/reala/motion design/`. These are diagnostics/studies, not the full 150-edit quiz or faithful recreations.

Drive full file downloads now work: actual 1080×1920 / 27.632 s `8hjWrzum_vQ` reference, collection manifest and correct BrandBird RAR were acquired, hashed and studied. Native frames at 3/18/24 s and responsive BrandBird interactions at 390/768/1440 px are recorded in `research/new_study_vdieos/`. The collection index has 259 metadata records / 60 archive plans; historical download claims are not new viewing. Direct YouTube yt-dlp requests still return proxy CONNECT 403. Do not route around denied destinations.

Earlier upload checkpoint: the user supplied `RDT_20261027_092910.mp4` directly. Its 25.067 s / 360×640 / 30 fps source is preserved in `evidence_video/reala/source/`. `qa/render-rdt-reference.mjs` renders the reference-derived `evidence_video/reala/normal edit/RDT_recopy.mp4` through universal tools: 752 frames, 750 distinct decoded hashes, one audible source track, 0.99736 decoded-audio correlation. This is a two-layer recomposition of the finished edit; existing titles/cuts/effects remain baked in. Independent recreation still needs original scene clips. Source access to that finished reference is resolved.

Headless exports now preserve top-level imported-video audio, trims, placement and volume. `qa/headless-video-audio-e2e.mjs` checks source offset, delay, overlapping gain, silence, mute, independent duplicate/replacement source windows and actual fast/layered video pixels. Visual speed curves are supported. Nested compound audio, nonlinear speed-remapped audio and audio time effects remain explicitly unsupported by this export path. Browser audio export remains on its existing engine.

The user merged the prior branches into **main** and explicitly asked to use it. Work started from `origin/main` at `ba7103b89600ef4afa2d4ac5a55e1be1a24ac1ea` on `codex/omniframe-device-glitch-production`. Preserve local/user work. Never hard-reset to the old Arena branch, force-push, or merge to main without authorization.

Read **`docs/CODEX_TASK_RECOVERY.md`** for the recovered quizzes A–T, YouTube/Drive requests, screenshot packs, exact file map and acceptance questions. `reports/repo-audit/historical-questions.json` preserves distinct historical feature/failure topics with all source heading lines. Old generated ledgers and check marks are claims, not verified completions.

## Verified implementation in this branch

- Seven real Blender-authored device GLBs, metadata and editable `.blend` sources in `public/models/device_transitions/`, with separate UV-mapped `ScreenSurface`. Browser Three renderer uses actual composited video; exact final handoff; perspective Canvas fallback retained.
- Nineteen device motion paths including spin, barrel roll and bounce; Device3D tab; right inspector for model/motion/fit/FOV/distance/angles/lighting/brightness/duration, reset and preview. Settings persist through `.omni`, undo and redo.
- All 5,000 authored NG recipes in the lazy UI pack; ordered layers, blend/opacity, keyframes, per-clip clocks, deterministic seeds and meaningful families. Zero-strength/all-blend identity, split-key/phase continuity, bounds and alpha tested.
- Eight additional geometric tools, shared preview/export drawing, correct closed-shape fill and star geometry; compact grouped toolbar.
- Denoise strength direction, dry bypass, RNNoise mix, retryable model sessions; sample-rate-aware DC rejection, linked normalization, peak guard; real measured audio meter. Repeated recorder exports retain sound and use range playback clock.
- Headless project reset clears prior paint/selections/compound stack/video frames; saved templates survive. Patch-only clips now enter the compositor; clone/gradient/four-tap blur affect real pixels using immutable samples and clip-local coordinates. Natural object-removal quality still needs work.
- Live MCP mask defaults, immutable curve persistence, undoable edits and invalid-input errors fixed. **21 live bridge tools; 69 headless registry tools**, not equivalent surfaces.
- Measured/scrollable viewport-safe timeline context menus with keyboard navigation; marker popup height bounds and Escape.
- Restored archived A–J recipe rendering through universal tools; regenerated outputs are in `qa-output/recovered-boards/`, machine results in its `report.json`. Board A offsets corrected after viewing actual output. Visual source-match acceptance remains separate.

## 5,000 recipe mandate — unfinished full-motion acceptance

Canonical source: `new_glitch/presets.ndjson`. Rebuild UI pack: `node scripts/build-glitch-recipe-pack.mjs`.

Canonical full-motion queue: `node qa/newglitch-batch.mjs --count=88`. Legacy `new_glitch/batch/glitch_batch.mjs` delegates to it. Only one writer at a time. The cursor is the next **1-based** recipe number; completed IDs repair old zero/one-based disagreements. Failures remain pending, checkpoints write atomically, interrupts finish the current item. Dedupe uses uniformly rebuilt v2 temporal luma signatures from retained MP4s.

Checkpoint at this update: **next 868; 602 retained; 253 historical/new duplicate decisions; zero failed**. Historical duplicate decisions remain historical; do not present them as newly re-reviewed. Continue until all 5,000 candidates have full-motion classification; perceptual/human acceptance is still separate.

All 5,000 passed three-frame shared-kernel checks and one active compositor frame each. `qa-output/glitch-v2/all-5000-compositor-diagnostic.mp4` is a single-frame-per-recipe diagnostic, **not 5,000 fully watched/unique videos**. Keep these counts distinct. Return to the queue after special tasks.

## Next unresolved work, oldest requirements first

1. Complete per-board visual review against actual instruction images; A–J replay success alone does not prove roto/inpaint accuracy. Board C explicitly requests **150 edits** and 15 speed curves; ten archived still-based variants are insufficient. Recover its original moving source, and S/T input media where absent. See the recovered task guide.
2. Reconcile individual YouTube inventory/frame/media records; `scripts/audit-study-evidence.mjs` found 98 sample sets with fewer than three distinct decoded images. Fixes for zero-metadata sampling and portrait stretching are in `scripts/extract-study-evidence.py`, tested with a real portrait fixture; remote worker has not been run. top-level `progress.json` conflicts with its checkpoint and older final report. Do not call metadata-only or sampled sheets continuous watching/audio review.
3. Published unrestricted policy now permits full Drive downloads, not just listing HTML. The full requested short, collection manifest and correct BrandBird mirror were acquired; `access-refresh.json` records hashes and actual probe data. Separate raw RDT scene sources and full pack pagination/cutouts remain unresolved. Do not reapply the old configuration draft or publish environment settings. Direct yt-dlp requests still return proxy HTTP 403. Collection metadata and sampled observations are in `research/new_study_vdieos/new_study_vdieos.md`; inventories do not count as full creator viewing.
4. Continue the 5,000 full-motion queue and review duplicates with declared metrics.
5. Device custom camera animation keys, material/reflection controls, real scene shadows/DOF/motion blur remain open; do not label them implemented. Lighting is real key/rim/hemisphere lighting, not an HDR environment map.
6. Broaden noise/separation acceptance beyond the current synthetic noisy-speech fixture. Do not call DSP a trained separator. Native Tauri build needs Rust/Cargo, GTK and rsvg dependencies.
7. Realtime MediaRecorder export has VFR/timing overhead; exact offline frame/audio export remains work.

## Every-run checks and rules

- Inspect Git status and current HEAD; use the latest user branch instructions.
- `npm ci` if dependencies are absent; retain inherited proxy and CA settings. Blender 4.3.2 is available here. FFmpeg/Chromium use lockfile-pinned packages.
- `npm run typecheck` and `npm run build`.
- Shared engines: `qa/{glitch-ng-layers-unit,device-rig-unit,drawing-shapes-unit,audio-output-math-unit,fx-split-continuity-unit,video-encoder-failure-unit}.mjs`.
- With fresh Vite running: `qa/{device-glitch-production-e2e,audio-strength-e2e,audio-bus-e2e,mcp-live-bridge-e2e,context-menu-viewport-e2e}.mjs`.
- Preserve existing workflows: `qa/{universal-tools-unit,tymm-lut-parity,alight-roundtrip,replace-template-demo}.mjs`.
- Visual QA: `qa/render-device-transition-reel.mjs`, `qa/render-glitch-v2-reel.mjs`, `scripts/create-qa-contact-sheets.mjs`; inspect actual outputs.
- Universal-tools law: no task-shaped tools or agent-authored answer pixels. Preview/export share `src/lib` engines; preserve project persistence and undo. Never delete user media. Keep ≤9 primary items per section. Exact directory spellings: `new_doc_toll_research`, `data_motiondesijg`.
- Regenerate audit after substantial changes with `python scripts/audit-project-history.py`. Use Git age, not checkout mtimes, for the seven-day window. Inventory is not functional or visual acceptance.
- Update `reports/STATE.md`, `reports/FEATURES.md` and concrete checkpoint/evidence. Never invent completion, watched counts or ≥80% similarity without a declared metric.

## Creative-workspace increment (local, not published)

See `docs/CREATIVE_WORKSPACE_20261031.md`: mobile stacking/hit ownership and drawer sizing repaired; grouped phone actions; fully bound original purple palette; combined transform modes; actual corner-pin and four liquify brushes with shared raster rendering, history and project persistence; headless video decoding fixed. Live MCP now 23 tools; headless registry remains 69. New proofs are under `evidence_video/`. All source requests and remaining limits are recorded in the new study. User instructed not to publish; keep changes local unless subsequently authorized.
## 2026-11-01 moving-effects, RDT, blend keys, previews, and GIPHY increment

All 1,152 Studio Looks now have individual moving MP4s plus a combined 38:24 reel under `effect_vid/`; the manifest proves 27,648 decoded frames. `new_work_qa/RDT_recopy1.mp4` is an independently authored 25.06-second Gojo edit built through the universal MCP tools, with 601/601 distinct decoded frames and audio. Added grouped blend-mode hold keyframes across browser/headless render paths, rendered MCP previews for effect/transition/LUT/text, paginated preset discovery, exact blur-search aliases, and a GIPHY search/import panel. See `docs/EDITOR_QA_20261101.md`. Native Tauri compilation remains blocked on this runner by missing Rust/Cargo, WebKitGTK 4.1 development files, and rsvg2; the desktop frontend IPC contract passes and the cross-platform installer matrix remains configured in CI.

## 2026-11-01 corrected text-matte and GIF-provider increment

`new_work_qa/RDT_recopy2.mp4` supersedes the first pass for review: 25.041667 s, 360×640 H.264 at 24 fps, AAC audio, 601/601 distinct decoded frames, SHA-256 `febe6a61368bc73def09ae3c2bea5f7bd16dbefa91f059c11fcbfbc831178c87`. It uses seven separate scene looks/speed curves and real duplicated negative video cropped inside every title, with keyed Screen/Color Burn holds. Screen is the evidence-based inference for the reference's bright cores; Linear Burn is not claimed. Browser and headless renderers now share editable video fill fields, and browser fills use an independent decoder so the matte does not fight the underlying clip for seek time. Settings → AI & APIs holds tab-only GIPHY and Klipy keys; the Media GIF Library tests provider switching, search, attribution, loading/download states and editable MP4 import. User has now explicitly authorized a GitHub push.
## 2026-11-08 — directional light/blur and subscription audit queue

Added a shared Point/Spot/Directional light compositor, professional directional-blur bias/spread/luma controls, ten focused recipes and icon-first light controls. Browser UI, headless rendering, catalog/sanitizer and a six-render contact sheet passed; the particle/overlay sliders no longer display `NaN`. Product targets are now explicit in `docs/PRODUCT_GOAL.md`. Details: `docs/DIRECTIONAL_LIGHT_BLUR_20261108.md`.

The uploaded 211-channel subscriptions CSV now drives a 36-batch, cookie-capable GitHub audit queue. Refined batch 1 indexed 889 entries / 814 candidates and acquired 20/20 selected videos (2.07 source hours) into 343 timestamped frames and 60 audio diagnostics. Full visual/audio review remains pending; sampled evidence is not a full-watch claim. Details: `docs/SUBSCRIPTION_TUTORIAL_AUDIT_20261108.md`.

## 2026-11-14 — preview interaction audit continuation

The ninth adversarial pass fixed duplicate custom-cursor bursts, moving burst
positions, timer cleanup, and filmstrip retries after empty/rejected renders.
The filmstrip browser check now requires both real imported assets and checks
the image before nested compound navigation. The repeatable smoke gate has nine
flows. All nine browser flows, 35 unit scripts, lint, typecheck and build passed.
The AST-based JSX-key scan removed two false alarms; 281 lower-severity source
findings remain. The large main bundle and placeholder background-removal apply
flow need follow-up; see `AUDIT_STATE.md` Cycle 9. No native build or real-time
4K claim follows from these checks.

## 2026-11-14 — functional still-image background cutout

The old background-removal modal no longer draws a fake subject or renames a
clip as a substitute for processing. It now previews the selected still image,
applies a color-edge matte, stores a transparent PNG asset and updates the clip
with Undo/Redo. The original asset remains available. A live browser test checks
alpha pixels, solid replacement, Program PNG subject pixels and `.omni` reopen.
The full gate passed 36 units, ten browser flows, lint, typecheck and build.
Video matting, complex backgrounds, images above the 2048 px output cap, native
builds and the main-bundle size remain open; see `AUDIT_STATE.md` Cycle 10.

## 2026-11-14 — cutout worker and transparency audit

Cutout preview now uses a cancellable worker and Apply commits the same PNG.
Closing, changing options, failure and completion release workers. Source alpha
is preserved over replacement backdrops; transparent corners no longer erase
black subjects. The feather slider now matches the engine's supported range.
All 36 units, ten browser smoke flows, lint, typecheck and build passed, plus the
cutout flow on the production bundle. Older-browser fallback parity was checked.
The 2048² sample kept UI timers running during processing. See `AUDIT_STATE.md`
Cycle 11 for measurements, remaining work and generated-media lifetime follow-up.
