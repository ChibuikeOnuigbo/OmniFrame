# Desktop installation and two-core playback

17 December 2026 • Cycle 45

## Playback on slower computers

For a complex shot, try **Settings → Playback & Performance → Low** with a 30 fps preview limit. Right-click a visual clip and choose **Render preview**. In 3D, switch to Camera View and choose **Render camera preview**. Enable **Keep previews on this device** to reuse saved sections. Full quality bypasses the cache. The **Lower resolution during 3D playback** option restores detail on pause.

Use the dropdown beside **Export video** for [fixed-rate MP4 or WebM](FIXED_MP4_20261217.md). Preview quality does not lower the export resolution.

## Measurements

I assigned two logical CPUs to Chromium and its child processes on the Linux host with software rendering. The container had a 32 GiB memory limit. Chromium reported two logical processors. I sampled the proportional set size of its processes every 250 ms, counting shared pages proportionally. Peaks include opening the project, preparing the cache and playing six passes. They exclude the development server and operating system. These figures cannot predict performance on the target 8 GB HP.

Each test includes three live and three cached runs with a 30 fps monitor limit. Both projects use 24 fps footage. Automatic 3D resolution reduction was off so the two settings could be compared. The program monitor can present the same source frame more than once. Its synchronous render time excludes some GPU work.

| Shot and quality | Cached size | Preparation | Live render | Cached render | Peak browser memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nocturne, Medium | 8.41 MiB | 4.99 s | 22.09 ms | 1.04 ms | 1,094 MiB |
| Nocturne, Low | 2.72 MiB | 4.24 s | 9.36 ms | 0.67 ms | 1,109 MiB |
| Aphelion, Medium | 14.01 MiB | 40.29 s | 24.92 ms | 1.10 ms | 940 MiB |
| Aphelion, Low | 3.68 MiB | 9.27 s | 6.57 ms | 0.44 ms | 889 MiB |

On Nocturne the program monitor presented 25.4 frames per second live and 28.6 cached at Medium. Low gave 30.0 live and 30.2 cached. In an earlier run before the replay change, the Medium and Low peaks were 1,170 MiB and 1,029 MiB, with live render times of 20.10 ms and 10.80 ms. Low consistently reduced the compressed cache size and synchronous render time. Browser memory varied between runs.

## Replaying a camera shot

On two cores, the six-second Aphelion shot at Medium could exhaust the available decoded frames on a rewind. The first cached pass displayed 139 camera frames. The second displayed zero and needed 46 live WebGL draws. A live draw can take long enough that the next frame is already outside the decoding window.

OmniFrame now prepares the next seven frames after a paused seek settles for 80 ms and starts preparing them immediately on Play. Outstanding decodes from an earlier seek release their slots to the latest position. A paused monitor still uses the source. The test in `qa/camera-preview-e2e.mjs` checks that the first image is available at rewind and that it is never shown over a paused edit.

After the change the three Medium replays displayed 140, 115 and 139 cached camera frames. Together they needed eight live draws, compared with 152 on three passes with the cache off. The Low cache displayed 408 camera frames with five live draws. Its three uncached passes required 369 WebGL draws. All six cached passes reached the end of the shot. Some frames were skipped during playback.

The benchmark waits for the actual 3D canvas to mount and reports the requested quality and browser hardware hints. Run Vite and choose the project, a unique clip name and the preview quality. The benchmark prints timing, cache size and presentation counts. For the memory measurements I sampled the browser separately.

```sh
taskset --cpu-list 0,1 node qa/benchmark-project-preview.mjs Nocturne.omni "Blue hour" medium
taskset --cpu-list 0,1 node qa/benchmark-project-preview.mjs Aphelion.omni "Ice shelf" low
```

## Production exports

I first opened four saved projects in the production editor, exported fixed-rate MP4 from the menu and checked that each project returned to its original playhead and mode. After decoding the videos I reviewed eight frames from each. In Aphelion the title rises from behind the ice ridge. Phase Shift cuts from the animated letters to a sculpted ring and back to the second title.

| Project | Output | Distinct frames | Menu to download | Audio offset against source |
| --- | --- | ---: | ---: | ---: |
| Aphelion | 960 × 540, 24 fps | 144 / 144 | 21.0 s | 0 samples |
| Phase Shift | 640 × 360, 24 fps | 240 / 240 | 11.0 s | 0 samples |
| Corazon | 960 × 540, 24 fps | 96 / 96 | 8.9 s | Silent |
| Nocturne | 960 × 540, 24 fps | 240 / 240 | 17.8 s | 0 samples |

These exports used the full cloud CPU allocation. The music comparison used cross-correlation at 48 kHz with the original project WAV files. Aphelion had 768 trailing samples of AAC padding. Phase Shift and Nocturne each had 256.

I repeated the Nocturne export twice more, hashing the timestamp and uncompressed pixel data of every frame at the browser encoder input. All 240 pairs matched. After H.264 compression 231 pairs differed. The mean absolute RGB difference was 2.93 on a 255-point scale. This test separates compression variation from a change in the input pictures. The independent audio comparison across builds gave identical decoded PCM for all three soundtracks.

## Six projects on two logical processors

I repeated the export test on the final production build with Chromium pinned to two logical CPUs and V8's old generation set to 512 MiB. The browser reported a 662 MB JavaScript heap limit. This setting leaves native allocations, media, GPU and other processes outside the limit. Some exports ran concurrently on the test host. Times below are individual runs.

| Example | What to inspect | Distinct frames decoded | Export time | Audio lag at 48 kHz |
| --- | --- | ---: | ---: | ---: |
| Aphelion | Moon, foreground occlusion and title reveal | 144 / 144 | 47.34 s | 0 samples |
| Nocturne | Layered footage, fades and dust | 240 / 240 | 22.32 s | 0 samples |
| Tidal Pulse | [Beat flashes and three transitions](FLASH_WORKFLOW_20261215.md) | 240 / 240 | 19.32 s | 0 samples |
| Halo | Mirrored sculpt and three camera keys | 96 / 96 | 8.53 s | Silent |
| Corazon | [Sculpted surface](SCULPT_BRUSHES_20261217.md) | 96 / 96 | 23.52 s | Silent |
| Phase Shift | Letter motion and ring cut | 240 / 240 | 13.34 s | 0 samples |

**Tidal Pulse contains flashing images.** All six projects reopened with embedded media. The sample pack uses the camera version of Halo. The earlier project opened on the flat star field in 2D mode. I checked the camera render against that background for all 96 frames and inspected the moving ring at eight points. To include 3D objects in the export, switch to Camera View before saving and exporting.

## Desktop verification

The [installer workflow](https://github.com/ChibuikeOnuigbo/OmniFrame/actions/runs/50013706829) builds from the repository with read-only access. It retains a package for seven days only when its platform tests pass. The tests use synthetic media. Original projects and local footage stay outside GitHub.

On the hosted Windows runner, the unsigned x64 installer registered the editor for the current user. The same version reinstalled successfully, and the installed executable had the Windows GUI subsystem. Edge exported fixed-rate MP4 and WebM on the bundled frontend and saved the clock project. Windows UI Automation then opened that file in the installed application through the system picker and selected fixed-rate MP4 at 24 fps. The WebView2 export contained the expected 15 frames and the cue at sample 12,002. The installer test closed Studio and removed the application and uninstall registration. Signing and upgrading from another version were outside this test.

On Ubuntu 24.04 the package manager installed OmniFrame, the 25 file checksums matched, Studio opened the project chooser under Xvfb and exited cleanly, and the package manager removed the application.

I also launched the executable from this package locally under WebKitGTK with a staged runtime and a virtual display. Through its menu I opened Nocturne and exported 240 distinct H.264 frames. The WAV comparison measured zero sample lag, and every interval between its 470 audio packets was 1,024 samples. Sound was checked by decoding the file. No physical audio device was present.

Both hosted runners exercised the Rust and Python model commands with the installed assets. I downloaded the retained installers, checked the GitHub artifact digests, extracted them and compared the 19 bundled resources with the checkout. The ten model files matched byte for byte. Nine Windows text files differed only by line endings. Local Linux inference also passed against both extracted resource sets.

## AAC source timing

An MP4 source with a tone at 500 ms revealed a difference between desktop and browser decoding. After trimming 250 ms, WebKitGTK placed the tone at sample 10,978. The intended position was 12,000 at 48 kHz. When starting from the beginning, WebKitGTK decoded 47 of the first 48 AAC packets. It also dropped the first packet on each seek. Chromium decoded all 48.

Fixed-rate exports and slow motion now test four consecutive AAC-LC packets with the local decoder. When the decoder returns exactly three frames of 1,024 samples, OmniFrame offsets the decoded timeline by one frame. Other codecs and decoders producing all four frames retain their original timing. The WebKitGTK probe with four different start positions now finds the tone at sample 24,002 on the original timeline in all four cases.

I reopened the saved clock project in the Debian application and exported a 625 ms marked interval. All 15 video frames were in the expected order, and the cue reached sample 12,002, about 0.04 ms after the target. The Chromium test includes an extra run that drops the first packet to exercise the correction.

## Native denoising and cutouts

Studio sends a WAV or PNG directly as binary data to Tauri. The strength or model identifier travels in a request header. The Rust command validates the strength and still restricts model names to the local allowlist. The cutout tool also reuses the input canvas to read the mask and releases the decoded bitmap.

To measure the input conversion, I generated 30 seconds of stereo 48 kHz PCM audio. I ran Tauri 2.12.7's JavaScript message preparation in six fresh Node 24 processes on Linux. I measured peak resident memory relative to the peak just before argument construction. Each message recovered the original bytes.

| Input path | Request body | Additional peak memory across three runs |
| --- | ---: | ---: |
| Numeric array in JSON | 19,318,172 bytes | 430–500 MiB |
| Binary WAV | 5,760,078 bytes | 0.25–0.38 MiB |

These figures cover JavaScript argument preparation only. The operating system, webview, Rust and model runtimes also use memory during inference.

A dedicated Linux Tauri test build used the production frontend functions and Rust handlers with a small test page. It returned a 1,048,620-byte WAV, rejected malformed strengths and returned four nonempty 128 × 72 masks. An additional browser test with a simulated desktop bridge and the real Python U²-NetP model compared two cutouts with the WebAssembly output. Intersection over union was 0.9985 for the portrait and 0.9953 for the car. This measures agreement between runtimes. It cannot establish accuracy against a manually traced subject. U²-NetP remains an optional local download.

The installers include the default model files. Native inference uses Python on the system path. For the tested dependencies use 64-bit Python 3.12 in an environment with [the desktop requirements](../qa/requirements-desktop.txt) installed and launch Studio with that environment active. If the Python path fails, Studio attempts the local WebAssembly runtime. The browser denoiser improved signal quality by 7.01 dB SI-SDR on the six-second noisy test clip.

## Starting without Python

The original Linux test webview exceeded 4 GiB resident memory during the first model run and did not finish before the one-minute test cutoff. I tested a smaller build of the ONNX runtime and then repeated the test with the revised app functions. Denoising, cutouts, shot detection and unified audio isolation share the CPU-only runtime. The GPU runtime loads separately for models that can use it. Both are packaged so an offline user can switch tools.

With Python removed from the test process search path, a Linux Tauri test build completed one second of denoising and all four mask models. Its last sampled webview peak was 351,672 KiB at three seconds. The browser test simulated missing Python by rejecting all five native requests. All four mask coverage values matched between the two fallback tests. The memory sample covers the test webview. It excludes the remaining app processes, editing a real project and any allocations between the last sample and exit.

The new CPU runtime uses a 14 MiB WebAssembly file. A device that also loads the GPU runtime can use more memory, and the package contains both files. All 16 bundle checks passed. The production editor transferred 452 KB of JavaScript at startup and fetched neither runtime on first load.

## Further checks

Type checking and production builds passed, including a build using the same tracked source folders as CI. The high-severity source gate passed with 268 remaining findings. Seven development suites checked camera previews, playback, sections, storage, local controls, fixed-rate exports and isolation. Six production suites checked exports, viewport menus, the live editing bridge, responsive layouts, sculpting and local preview settings.

The private example pack contains six editable projects and their rendered movies. All 29 embedded media files matched the SHA-256 hashes in the project manifests. Chromium loaded each movie and downloaded every project from the local gallery at 375 and 1,240 pixels wide.

A separate production test saved a project, reopened it in a fresh Chromium context and simulated unavailable H.264 encoding. Studio explained how to use WebM, preserved the playhead and marked range, and produced no partial MP4. Choosing fixed-rate WebM then produced the expected 15 frames with the audio cue at sample 12,002.

A repeated hard-cut scan once added a duplicate marker two frames after an existing one. The scanner now samples just inside each frame and accounts for decoded frame rounding when comparing its own markers. Three consecutive runs found all three cuts, kept a manual marker at the first cut, added nothing on rescan and passed undo, redo and project reload.

The speed tests exported all 15 remapping curves and matched 120 masked and unmasked samples against expected media positions. The compound-clip source clock, project reset and patch compositor tests also passed.

Real-world performance on the HP laptop, physical pen pressure, cross-version upgrades and full feature coverage across CapCut, Premiere and Resolve remain open. This run did not review the tutorials behind the Google sign-in screen.
