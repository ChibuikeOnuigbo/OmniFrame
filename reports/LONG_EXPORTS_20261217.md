# Longer MP4 and WebM exports

17 December 2026 · Cycle 46 · application build `81df3e3d`

## Save a video

Open **More export formats** beside **Export video**. Choose **MP4 · Fixed frame rate** or **WebM · Fixed frame rate** to download a movie. When a disk icon appears beside the format, use it to choose a destination before rendering. This saves the output as it is encoded and avoids the 192 MiB download ceiling. Existing file contents are replaced when the export completes successfully. An interrupted save can leave a newly created empty file.

Use In and Out to export a section. The fixed-rate commands step through every frame. The previous one-minute restriction has been removed. Each range can contain up to 65,534 frames. The hardware, encoder, available storage and media can impose lower limits. H.264 requires even dimensions. For retimed audio use the primary **Export video** button. For a silent image sequence choose PNG.

To speed up editing, use **Settings → Playback & Performance → Low** and right-click a visual clip to **Render preview**. In Camera View use **Render camera preview**. Fixed-rate export uses the full program frame. See [two-core playback measurements](DESKTOP_CHECKS_20261217.md).

## Memory and timing

- The mixer keeps a decoder cursor per active clip and assembles each clip's packets on its own source sample clock. It resamples a block at a time. This avoids gaps from rounding the time of every packet separately.
- A complete stereo output block contains 184,320 samples per channel at 48 kHz, or 3.84 seconds. That is 180 AAC packets or 192 20 ms Opus packets. The final block uses only the remaining samples. Silence before the first clip is retained. A silent project skips the audio encoder.
- The 96 MiB guard now covers source buffers for the current block. Decoder, input, graphics, browser and operating system memory are additional. The ordinary download path uses immutable 1 MiB pages. The muxer can update earlier bytes without allocating another copy of the whole movie.
- Direct save uses the browser's File System Access API when available. It checks the project and sequence after file selection, checks transport ownership during rendering and commits the writable file only after muxing completes. A failed or cancelled render aborts the write.

## Verified results

With the production build in Chromium on two logical CPUs, a 61.125-second range at 23.976 fps exported 1,466 H.264 frames at 320 × 180 and 2,867 AAC packets. Five independent stereo tracks each contributed 57 seconds at one fifth gain. Their decoded 48 kHz float samples total about 104.4 MiB. The largest observed output block was 184,320 samples. Every video timestamp was within 0.1 ms of its expected time. Every successive AAC timestamp advanced 1,024 samples. The first audible sample was 192,003, three samples after the intended four seconds. At the 14 block joins within the tone, the lowest waveform correlation exceeded 0.99999.

A cancellation after a partial MP4 write and an injected disk-full error during WebM finalization both preserved a pre-existing file. Retrying produced 129 WebM frames with an Opus onset three samples after its target. The test supplied a browser-private file handle in place of the native picker. Real writes, closing, aborting, exporting from the menu and decoding the saved files were exercised. The largest of these movies was 8,757,747 bytes. A separate synthetic test read back all 201,326,592 bytes at the ordinary download ceiling after header and page-boundary patches. A one-byte overflow was rejected. Direct export of an actual movie over 192 MiB remains unmeasured.

During the whole long-export test, sampled peak Chromium process-tree proportional set size was 714.5 MiB over 143 samples. The Linux host had a 32 GiB limit. The test constrained CPU affinity and left the memory limit unchanged. This measurement excludes the test controller and FFmpeg. Larger images, more layers and different GPUs can change it substantially.

For six 11.7-second audio trims, the test compared 561,600 samples per trim with the first channel of a separate FFmpeg decode. At 32 kHz AAC, 261 samples previously differed by more than 0.05 in normalized amplitude, with a peak error of 0.2384. After packet joining the peak was below 0.00062. Across AAC and PCM at 32, 44.1 and 48 kHz the largest difference was under 0.013, at 44.1 kHz.

## Project and interface checks

All six original example projects reopened and exported on two logical CPUs. The 1,056 frames were decoded at 24 fps. The four examples with sound showed zero samples of measured lag against the source tracks. Halo and Phase Shift matched the earlier decoded pictures exactly. The other four had small picture differences. Their frame-to-frame motion correlations against the previous exports ranged from 0.99925 to 0.99998 at 320 × 180. Each had the same frame of greatest change. Matching timestamps had the lowest mean error among offsets of up to two frames each way. These checks measure alignment and visual differences, without establishing the cause of the differences.

The 12 development and production checks covered fixed-rate MP4 and WebM, 3D scene export, the camera path, track depth, sculpt brushes, the project format, saved preview reuse, responsive panel layout, context menus, the live tool bridge and panel help. The browser tests now cancel via the UI and modify a live 3D scene while exporting. Archive corruption tests load the test library from the test runner. The production host never needs to serve source files or dependencies. All 16 production loading checks passed. The speed-curve suite matched 120 media samples and exported all 15 curves.

## Desktop builds

Both platforms passed the [installer workflow for this build](https://github.com/ChibuikeOnuigbo/OmniFrame/actions/runs/50017249274). The Windows runner installed the unsigned x64 package, reinstalled the same version, opened a saved project in the installed app, exported an MP4 from WebView2 and silently uninstalled. The bundled frontend in Edge also exported MP4 and WebM. The Ubuntu runner installed the amd64 package, opened Studio and its project dialog, shut down the app and removed the package. Both runners verified 19 bundled resources, local denoising and the four cutout models with the optional Python dependencies.

I checked each artifact against its GitHub digest, tested the installer archive and rechecked the extracted resources. On Linux I also ran the packaged executable under a virtual display. The first automation attempt left the GTK file chooser open. I moved it into view, corrected the test driver's keyboard shortcut and confirmed that it closed after selection. The native Linux and Windows exports of the same short project each had 15 frames. Both placed the cue at sample 12,002, two samples after its intended position. The packaged Linux app also reopened Nocturne and exported 240 distinct frames. All 469 AAC packet intervals were 1,024 samples. The measured lag against the original music was zero samples, with a waveform correlation of 0.998201.

These checks cover the regular desktop export route. The physical HP, physical pen pressure, upgrades between different releases, Windows without Python and full feature parity with other editors remain unverified.

## Reproduce

Use the repository's pinned Chromium and FFmpeg dependencies. Set `URL` to the running Studio page, including `/#studio`. The mixer test needs the Vite development server. The long test also runs against a production preview.

```sh
npm run typecheck
npm run lint
node qa/movie-chunks-unit.mjs
node qa/mix-clock-e2e.mjs
node qa/long-fixed-export-e2e.mjs
node qa/fixed-mp4-e2e.mjs
node qa/fixed-webm-e2e.mjs
node qa/scene-offline-e2e.mjs
node qa/track-depth-e2e.mjs
node qa/camera-path-e2e.mjs
```
