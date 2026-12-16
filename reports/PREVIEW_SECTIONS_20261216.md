# Render more than one section of a timeline

16 December 2026 · Cycle 42

## Editing

1. Open **Settings → Playback & Performance**. Select **Laptop** to reduce playback work on a small machine. To reuse sections after reopening the same file in this profile, enable **Keep previews on this device**. The default is off.
2. Right-click a visual clip and choose **Render preview** in 2D or **Render camera preview** in Camera View. For a transition, set In and Out on either side of the cut and choose **Render In/Out preview**. Green lines identify prepared sections.
3. Repeat at the next shot or transition. The latest section takes priority where ranges overlap. Other parts of an older section still play. Covering a whole section replaces it. Cancelling the next render or failing to encode a replacement leaves completed sections intact.
4. With multiple sections, open **Playback & Performance** and click a time range to seek to its start. Use its trash button to remove only that section. Right-clicking a clip also offers **Clear preview** for the section at the playhead or the most recent matching section. **Clear all** releases this project's ranges. **Clear saved previews** removes disk copies across this profile while keeping the active sections in memory.
5. Save any unsaved edits as an `.omni` project. Wait for **Saved on this device**. Open the identical saved version on the same site and profile or in the desktop app that saved the preview. Local copies stay out of portable projects. See [storage and privacy](SAVED_PREVIEWS_20261216.md) for file matching and legacy settings.

Playback uses a shared window of up to seven decoded bitmaps. Clip-local indices can repeat across shots, so the player identifies frames by their compressed image and checks intervals in newest-first order. A cold seek uses the live renderer until a frame is ready. Paused viewing, scrubbing, Full quality and exports still use the live project. The original timeline supplies audio.

## Limits

Each section covers at most 60 seconds and 30 fps. The completed set holds at most eight sections, 3,600 frames and 96 MiB of compressed images. Adding a section evicts oldest sections until the set fits. A replacement can use additional temporary memory until it succeeds. Decoded frames, active rendering and database work are outside the compressed size limit. The disk budget remains eight saved versions and 256 MiB across them. The record keeps the newest section in the earlier single-preview format and includes its older siblings. A changed project or visual edit still invalidates the whole active set. In scenes with a 3D object, selecting a different clip can change its rotation clock and also invalidates previews.

## Verified workflows

- *Phase Shift* has a Snap Zoom transition at three seconds and a Bloom Iris at seven seconds. The two marked sections from 2.5 to 3.5 and 6.5 to 7.5 seconds stayed available together. All 48 cached frames were compared with the editor's PNG exports at 640 × 360. The largest per-frame mean absolute RGB differences were 2.302 and 2.244 levels out of 255. The production browser restored both after a restart. Removing one and reopening left just the second. The guide uses actual screen captures with processing waits shortened.
- *Aphelion* restored two separate one-second camera ranges across six visual layers. During the production browser test the cached presentation counter advanced to 16 and then 37. Deleting one section left only the other six coverage lines on the next launch.
- The synthetic cut test checks pixel colors before, at and after the boundary in each direction, including overlapping marks, cancel, an injected JPEG failure, combined disk usage, malformed sibling recovery, seeking, selective deletion and edit invalidation. A separate unit test covers fractional frame rates and frame, section and byte eviction using synthetic sizes.
- Keyboard and pointer tests exercised expandable menus at 390 × 640, 1024 × 500 and 1440 × 900. Right opens and focuses the first item. Left or Escape from a child returns to the parent. A click after a hover keeps the submenu open. Repeated checks passed after an intermittent failure in the earlier menu. Gap tools, voice isolation, beat markers and the inspector's Voice Target method were exercised separately.
- Eighteen unit suites, type checking and all 16 production startup checks passed. Initial JavaScript measured 451 KB transferred and 1,546 KB decoded. The high-severity gate passed with 269 lower-severity findings.

## Desktop checks

The extracted Debian amd64 app rendered two adjacent 2.5-second sections of *Nocturne* at 854 × 480 and 24 fps. All 120 saved JPEG files matched their SHA-256 checksums after a restart. Playback crossed from the title into the city shot. Removing the first section reduced the file count to 60, and all remaining checksums matched. Both windows closed normally. The test used a virtual display and staged WebKitGTK libraries. GTK reported a startup warning during file selection and no physical audio device was available.

The Debian package passed 25 file checks. The Windows archive passed integrity and extraction checks, including the x64 executable after Tauri's installer stamp and a byte comparison of WebView2Loader. Nineteen resources matched in each package. Denoising and four ONNX cutouts ran on each extracted payload using Linux Python. The Windows installer remains unsigned. Actual Windows installation, playback, inference, upgrade, removal and performance on the target laptop remain untested.

## Reproduce

Start the local Vite development server after installing the pinned dependencies. Set `URL` to the local studio route. The sections and storage tests require development modules. The local preview, menu, inspector and live tool tests can also run against the production preview.

```sh
node qa/preview-ranges-unit.mjs
node qa/preview-sections-e2e.mjs
node qa/preview-storage-e2e.mjs
node qa/local-preview-e2e.mjs
node qa/camera-preview-e2e.mjs
node qa/preview-cache-e2e.mjs
node qa/context-menu-viewport-e2e.mjs
node qa/audio-section-context-dismiss-e2e.mjs
node qa/mcp-live-bridge-e2e.mjs
npm run typecheck
npm run lint
node qa/bundle-budget-e2e.mjs
```
