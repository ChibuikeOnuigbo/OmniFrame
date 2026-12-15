# Flash effects, motion transitions and frame export

## Build a beat edit

1. Open **Effects → Catalog**, select **On clip** and search for **Black Flash**. The first version dims the shot. **Black Flash 2** attacks faster, removes color at the peak and increases contrast as the image recovers. Both use the same editable controls.
2. Set **Repeat** to **once** for a single hit or **beat** for a repeating pulse. Set the project music tempo in the effect's BPM control. At 96 BPM each beat lasts 0.625 seconds. With **Delay** at 50%, the first low point lands 0.3125 seconds after the bar begins.
3. Trim or move the strip to match the action. **Width** controls the fraction of each beat used for dimming and recovery. **Depth** sets the darkness. **Punch** changes the attack, saturation and contrast. Depth and other numeric settings accept keyframes. Click the tile to audition and use the plus button to commit.
4. Place **Shutter Whip**, **Bloom Iris** or **Snap Zoom** across a cut for a moving reveal. Their starting durations are 0.4, 0.6 and 0.5 seconds respectively.
5. For a shot that drops pictures during real-time recording, mark In and Out, then choose **More export formats → PNG sequence (.zip)**. The ZIP contains numbered, full-resolution pictures only. The project frame rate appears in the filename. Use shorter ranges for archives over 256 MB. The regular video export includes sound.

**Flashing images.** A constant tempo ranges from 30 to 120 BPM. Multiple effects, source edits and animated settings can change the actual rate of light and dark changes. Check the finished video before sharing. [W3C guidance](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)

## What informed the design

CapCut's [desktop flash tutorial](https://www.capcut.com/resource/how-to-do-flash-effect-and-flash-transition-in-capcut) describes a trimmable Black Flash effect and mentions a possible Black Flash 2 variant. It explains how to line up the darkest part of the effect with a beat. The [transition tutorial](https://www.capcut.com/resource/popular-capcut-transitions-and-how-to-use-them) covers aligning cuts and masks. Neither specifies proprietary rendering curves. Both OmniFrame effects use original envelopes, a separate effect clock and the shared Canvas filter path. Unaffected beats require no additional filter. Neither effect needs a pixel readback.

We read the written guides and downloaded eight public creator previews from the video metadata on CapCut's template pages. FFmpeg decoded 3,631 frames. We measured per-frame brightness and inspected groups of frames around 32 changes. The [Black Flash Edit collection](https://www.capcut.com/explore/black-flash-edit) includes character-themed videos. A title cannot establish which preset an editor used. No CapCut clips, project files or weights are bundled in the editor.

| Preview and credit | Frames | What the inspected frames show |
| --- | --- | --- |
| [EPIC TRANSITION by RH.Studio (ON)](https://www.capcut.com/template-detail/EPIC-TRANSITION/7572349026905935157) | 446 | A moving snowboarder goes nearly black at 5.233 s and recovers as motion continues. Seven consecutive frame means are 95 → 2 → 11 → 23 → 38 → 54 → 69. At 8.333 s the template cuts to another shot through a similar near-black frame and then reveals a snowboarder on a rail. Means 161 → 2 → 12 → 27 → 43 → 61 → 79. The asymmetrical recovery is the clearest visual reference for a dark accent. |
| [Flash Velo by Tpop](https://www.capcut.com/template-detail/Flash-Velo/7445796330917661957) | 320 | Around 2.067 s, 4.033 s, 7.367 s and 9.333 s, the same shot remains visible through a sudden brightening and gradual falloff. At 4.033 s the mean goes from 92 to 158 then falls to 150 over five more frames. |
| [flash photo edit by alexis](https://www.capcut.com/template-detail/flash-photo-edit/7304754299957955847) | 419 | At 5.333 s a dark placeholder jumps from a mean near 3 to 253, then reveals a violet placeholder through a white-to-color ramp. The sampled first six post-cut means are 253, 201, 148, 97, 44, 31. Text blur clears during recovery. |
| [flashback by sonic](https://www.capcut.com/template-detail/flashback/7392307847951830289) | 385 | Alternating numbered solid placeholders make the rapid cuts observable. Around 6.92–7.25 s the edit alternates pink clip 7 and light clip 8, with brief level changes in each held card. |
| [Black Flash Edit by YuhLXKE](https://www.capcut.com/template-detail/viral-trend-capcut-flash-edit/7572013443683732791) | 596 | A comics-character montage uses cyan outlines and trails, transitions to a black silhouette on near-white at 4.10 s, and switches to red horizontal smears at 5.067 s. |
| [Black Flash Edit by djuice.lol](https://www.capcut.com/template-detail/flash-fyp-capcut-edit-viral/7541000263851576637) | 511 | A comics-character montage uses red motion streaks, a near-white silhouette insert from about 9.433–10.167 s, and a hard cut to a near-black end card at 16.40 s. |
| [Black flash edit by 47Clips](https://www.capcut.com/template-detail/Tuff/7543013174677720373) | 510 | Animated faces cut to a masked comics character. Blur and glow cover a cut at 4.87 s. The red character sequence alternates sharp poses and heavily defocused enlargements around 13.4–14.6 s. |
| [Black Flash Edit by デDRG𝐙𝐞𝐧𝐨𝐱害怕](https://www.capcut.com/template-detail/mbapppe-fyp-viral-fypcapcut/7541647268324150589) | 444 | A green-gray football shot softens into a brief very dark frame at 8.167 s, then switches to a red character composite. Horizontal motion trails and repeated bright red band changes appear around 9.8–10.9 s. |

## Tidal Pulse

The acceptance edit uses four 2.5-second shots and a 10-second original stereo score at 96 BPM. The [Pexels license](https://www.pexels.com/license/) covers the footage. Each source was prepared as a 960 × 540 VP9 clip at 24 fps with spare footage for the cuts. The editor imported these files and the WAV, created two tracks, applied both flash effects and all three transitions and saved the result. The reopened project contained five media attachments, each with a verified SHA-256 digest. Each original provider URL survived as text.

| Start | Shot and creator | Incoming transition |
| --- | --- | --- |
| 0 s | [Dawn, Salim Da](https://www.pexels.com/video/dramatic-silhouette-jogging-at-sunrise-34997644/) | Opening shot |
| 2.5 s | [Forest, Ruvim M](https://www.pexels.com/video/video-of-forest-1448735/) | Shutter Whip |
| 5 s | [Surf, Salva F. Ayala](https://www.pexels.com/video/4k-drone-mediterraneo-15226109/) | Bloom Iris |
| 7.5 s | [Shoreline, HTJ Media Advertising](https://www.pexels.com/video/a-man-running-on-a-beach-at-sunset-28473079/) | Snap Zoom |

### How export timing was checked

The native, real-time WebM contained 64 video frames in one busy run. We opened the saved five-clip project in the production build and repeated the export from the menu. This second recording decoded to 139 VP9 pictures and audible Opus audio across about ten seconds. Offline PNG export waits for each committed picture. An initial run produced 240 files but only 191 distinct pictures. Seeking to 1/24 s could land just before the WebM timestamp of 42 ms. Moving the original-media decoder request 1.1 ms into the frame fixed the repeated frames in the ramp test and this edit. Effects still evaluate at exact project times. This check covers Chromium and the tested 24 fps files. Source videos with held frames or other frame rates can legitimately repeat pictures.

The final ZIP contained 240 distinct PNGs. The review MP4 was encoded externally with FFmpeg from those pictures and the exact WAV embedded in the project. The decoded file had 240 H.264 frames at 24 fps, 960 × 540 pixels and 10.000 seconds of AAC audio. We inspected frames around all three transitions and used the [C++ analyzer](../qa/measure-pulses.cpp) to measure the pulses. The minimum in each seven-frame window landed on the expected frame, counting from zero.

| Target frame | Mean gray at minimum | Six frames later |
| ---: | ---: | ---: |
| 15 | 68.2 | 146.2 |
| 90 | 17.5 | 53.0 |
| 135 | 77.1 | 118.4 |
| 150 | 60.6 | 118.7 |
| 165 | 44.0 | 121.9 |
| 210 | 35.2 | 121.0 |

### Repeat the checks

Start Vite and set `URL` to the local Studio URL including `/#studio`. The browser checks use the repository's pinned Chromium and FFmpeg. The analyzer accepts 96 × 54 grayscale frames at 24 fps.

```sh
node qa/beat-flash-unit.mjs
node qa/beat-flash-e2e.mjs
node qa/frame-sequence-e2e.mjs
node qa/motion-transitions-e2e.mjs
c++ -std=c++17 -O2 qa/measure-pulses.cpp -o /tmp/measure-pulses
FFMPEG=$(node -p "require('@ffmpeg-installer/ffmpeg').path")
"$FFMPEG" -v error -i review.mp4 -vf fps=24,scale=96:54 -pix_fmt gray -f rawvideo - | /tmp/measure-pulses
```

The catalog check sampled one synthetic midpoint for each of 375 transitions. The focused motion test also exercises portrait and landscape geometry, adjoining cuts, shape masks, thumbnail rendering, placement, and decoded WebM frames. It uses extended 1.6-second cuts so that the real-time recorder can capture the midpoint under load. These tests do not assess artistic quality across all media.
