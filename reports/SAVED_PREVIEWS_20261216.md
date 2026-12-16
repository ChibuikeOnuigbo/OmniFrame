# Save playback previews on this device

16 December 2026 · Cycle 41

## Reuse a render

1. Open **Settings → Playback & Performance**. For an 8 GB laptop, start with **Laptop**. Enable **Keep previews on this device**. It starts off. Search Settings for **disk** to find it or **draft** to find lower-resolution 3D playback.
2. Right-click a visual clip. Choose **Render preview** in 2D or **Render camera preview** in Camera View. To work across a cut, mark a different interval with In and Out, then choose **Render In/Out preview**.
3. If you have unsaved changes, save the project as an `.omni` file. Wait for **Saved on this device** under Playback & Performance. The green timeline line shows the range available for playback.
4. Reopen the same saved file in the same browser profile and site or the same desktop installation. Press Play. Pause, scrubbing, full-quality viewing and export use the original project. Choose **Use rendered preview** to switch the cache on or off for comparison.

**Clear** beside the current preview releases the active range and deletes its saved copy. **Clear saved previews** removes all local copies in that profile and keeps the active range in memory. Turning storage off also removes saved copies. These actions leave the source files and project intact. While enabled, saving or rendering again can populate the cache again.

## Storage and privacy

- Rendered JPEGs can show private content. They live in this app’s IndexedDB storage. The project file contains neither preview images nor a device’s playback resolution. Older projects can no longer change that preference when opened. A browser may reclaim local data or restrict storage. A saved preview is disposable and cannot restore a lost project.
- Each saved version has at most one range of up to 60 seconds, 30 fps and 96 MiB. The player normally retains at most seven decoded bitmaps. The oldest preview is evicted first when the next save would exceed eight versions or 256 MiB of compressed frames. Filesystem and database overhead are extra.
- Matching uses a versioned SHA-256 of the saved manifest, including the verified media checksums. A changed image under the same name misses the cache. Opening a renamed copy of the identical file can reuse it. Another save may create a new version even without a visual change because the manifest includes save metadata. External file and network references for source media and 3D models are excluded.
- Visual edits detach the current range. Late reads are ignored after a project switch. A failed write rolls back the size index and frame data together. Invalid records and failed decodes fall back to the live renderer. Changing how the renderer interprets the same project requires a cache key version change.

## Verification

For a separate benchmark, three fresh Chromium profiles each opened *Aphelion*, rendered the six-second **Ice shelf** shot and restarted three times on the Laptop profile. Median time from choosing the file to visible preview coverage was **8.103 seconds** for the first open with rendering and **2.265 seconds** for the nine reopens. Reopens ranged from 1.779 to 3.205 seconds. The first open includes opening the clip menu and starting a render. The test excludes browser startup, uses software graphics in the cloud and overlaps a package build. It measures this workflow on this machine only.

The production browser test used three separate Chromium processes with one temporary profile. The private six-second *Aphelion* file includes masks, a title, depth layers and camera movement. Initial preparation varied with cloud load. Two runs during desktop builds took 12.246 and 20.400 seconds. On the second launch of the final build the editor restored the preview without another render. The presentation counter reached 68 and advanced to 93 after clearing saved copies and playing again. The third launch confirmed storage was off and there was no preview range. The companion 30-second screen guide shortens the processing and restart waits.

- A 24-frame 2D test checks opt-in, same-name media replacement, edit invalidation, a legacy Full project on a Medium device, corruption, targeted removal and deletion of the dedicated database. A separate test decodes beyond the first seven frames after clearing disk storage. Version and byte eviction use synthetic index sizes. Blocked IndexedDB and a simulated quota exception during the second store write exercise recovery. Chromium reported a reduced test quota but accepted larger writes, so actual disk exhaustion remains untested.
- The live tools test now saves and reloads through editor actions on both development and production builds. It checks speed, source trim, volume, blend keys, effects and mask regions. Other browser checks covered project lifecycle, menus, camera rendering, depth overlap, responsive geometry, device settings, offline rendering and 2D playback.
- Seventeen unit suites passed. Type checking and the high-severity scan passed. The scan still lists 269 lower-severity findings. The production startup checks passed 16 of 16 with 450 KB of initial JavaScript transferred and 1,543 KB decoded.
- A separate WebKitGTK test reproduced a disk leak. Clearing the object stores left two JPEG files after the database records were gone. Deleting the dedicated preview database left zero. Targeted delete and overwrite both released superseded files.
- WebKitGTK could also stop decoding frames after the disk copies were removed. The player now detaches compressed data in groups of at most 16 images before using a restored range. A regression test in a temporary profile removed 144 JPEGs and checked that all 144 frames could still decode with the expected colors.
- The extracted Debian app restored a 426 × 240, 24 fps preview from the prior build. All 144 frame checksums matched. After clearing local copies, the six-second camera move played with the range still active. The next launch showed zero saved frames, the Laptop profile still selected and no coverage indicator. The earlier cleanup test also removed 144 orphaned JPEGs. Both final app windows closed normally. Tests used staged WebKitGTK, a virtual display and no physical audio device.

## Desktop packaging

Both payloads passed 19 resource checks. The Debian package passed all 25 file checks. The Windows NSIS archive passed extraction and integrity checks. The x64 executable matched the release build after accounting for Tauri’s installer marker. The WebView2 loader matched byte for byte. Linux Python ran denoising and the four ONNX cutout models from each extracted payload. Windows remains unsigned. The actual Windows install, native playback, sidecar setup, upgrade, uninstall and behavior on the target HP remain unverified.

## Repeat the checks

Install the pinned dependencies. Start Vite and set `URL` to the studio route. The local-preview and live-bridge scripts also run against a production Vite preview. The storage and camera tests import source modules and need the development server.

```sh
npm run typecheck
npm run lint
node qa/omni-project-privacy-unit.mjs
node qa/local-preview-e2e.mjs
node qa/preview-storage-e2e.mjs
node qa/mcp-live-bridge-e2e.mjs
node qa/camera-preview-e2e.mjs
node qa/preview-cache-e2e.mjs
node qa/bundle-budget-e2e.mjs
node qa/benchmark-preview-reopen.mjs /path/to/Aphelion.omni "Ice shelf"
python3 qa/preview-storage-webkit.py --port 5173
```

The benchmark accepts a trusted local project with a uniquely named visible visual clip. Use a project saved in Camera View for 3D. The last command needs Linux WebKitGTK 4.1, GTK 3 and a display. The guide uses the production editor from the first restart test. Private footage, project files, installers, profiles and test images stay outside the repository.
