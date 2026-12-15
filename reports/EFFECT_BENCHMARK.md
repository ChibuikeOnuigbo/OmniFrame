# Effect timing and output checks

## Full sweep with Black Flash and Black Flash 2

On 15 December 2026, Chromium 153.0.8010.0 ran `node qa/effect-kernel-benchmark.mjs --all` on 305,019 distinct IDs including 11 saved aliases. The synthetic 48 × 27 probe produced 284,043 visibly changed frames, 20,974 transparent frames, and two unchanged frames (`ckey-red` and `vs2-text-transform`). Both new effects changed the probe. All timings were finite and nonnegative. The median was 0.420 ms and the 95th percentile was 5.410 ms.

Media encoding, browser suites and inference shared four CPU equivalents during this sweep. The timing distribution includes that contention, so it cannot isolate a speed change from the earlier run. These numbers exclude decoding and timeline playback. See [the real edit and pulse measurements](FLASH_WORKFLOW_20261215.md) for full-motion checks.

## Full sweep with Luma Unsharp Mask and Chroma Denoise

On 14 December 2026, Chromium 153.0.8010.0 timed 305,017 distinct IDs. This covers the 305,006 catalog entries and 11 saved directional aliases. Each received one synthetic 48 × 27 frame using `qa/effect-kernel-benchmark.mjs --all`. All timings were finite and nonnegative. The median was 0.235 ms and the 95th percentile was 1.440 ms. Other checks shared the Linux host during the run. These timings exclude media decoding and the rest of timeline playback.

Both new filters changed the sample. In total, 284,041 results were visible and changed, 20,974 were transparent, and two left the input unchanged (`ckey-red` and `vs2-text-transform`). A single frame cannot establish that a motion or keying preset works throughout a clip. See the exceptions below and [detail filter measurements and decoded output checks](STUDIO_POLISH_20261213.md).

**For slower machines, start at a low preview resolution.** At 320×180 the median across 156 image examples fell from 4.13 to 2.17 ms. At 960×540, 46 of 160 still exceeded 33.33 ms for a single effect, leaving no time for the rest of a 30 fps frame. The slowest examples included Aura Light (195 ms), VHS Tracking (176 ms), Prism Repeat (163 ms) and Turbulent Flow (159 ms). Test a specific stack on the target machine before relying on real-time playback.

## Representative comparison

Headless Chromium 153.0.8010.0, Linux cloud host, Xeon Platinum 8573C, four CPU equivalents shared with concurrent work. This is a software canvas diagnostic. Consumer hardware, full playback, media decoding, export speed, visual uniqueness and motion acceptance remain unverified by this benchmark.

Each browser run takes the median of seven renders after three warmups per ID. At 320×180 the figures use the median per ID from three fresh runs per revision (before/after, after/before, before/after). At 960×540 each revision ran once. Percentiles summarize example IDs with equal weight and exclude the text-only bypass. The baseline used an archive of `2710eb4e` and the same driver as the working copy.

| Frame | Image examples | Median ms before → after | p95 ms before → after | Over 33.33 ms before → after |
|---|---:|---:|---:|---:|
| 320×180 | 156 | 4.13 → 2.17 | 14.62 → 11.14 | 2 → 0 |
| 960×540 | 160 | 25.62 → 19.18 | 126.36 → 86.76 | 59 → 46 |

At 320×180 Aura Light `ofx-000006` fell from 80.02 to 23.98 ms. Retro Signal `ofx-000007` rose from 7.38 to 12.23 ms. Preset timing and output also changed for Retro Signal, Card Flip and some grades. The comparison includes correctness changes and host variability.

## Updated sweep with RGB Levels and Split Toning

The 13 December follow-up included all six new presets. Chromium 153.0.8010.0 processed **305,015 unique IDs** at 48×27. The browser catalog lists 305,004 entries. The benchmark also covers 11 saved directional aliases. Every timing was finite and nonnegative. The median was 0.240 ms per ID and the 95th percentile was 1.485 ms in this shared-host run. Each ID received one tiny frame. These times exclude media decoding, timeline compositing and display.

All six new IDs changed visible pixels. Overall, 284,039 IDs changed the fixture and remained visible, 20,974 produced transparency, and two left it unchanged. The exceptions were the same Prism Repeat variants, vertical oscillators, red key and Text Transform discussed below. See [the editor test report](EDITOR_CHECKS_20261213.md) for larger frames, program-monitor checks and recorded output.

## Original paired sweep at 48×27

Both recovered CSVs matched all **305,009** catalog IDs and groups in order, with unique IDs and finite nonnegative timings. They cover 10,632 built-in IDs (including 11 saved directional aliases), 5,000 authored Glitch NG recipes and 289,377 indexed variants. The browser lists 304,998 choices with the pack loaded. The table separates indexed families from catalog categories. Each timing includes one synthetic frame and its pixel readback, with no warmup. Across all IDs, the summed kernel time fell from 542.79 to 235.76 seconds. Median time held at 0.30 ms and p95 fell from 9.56 to 2.35 ms. These measurements are noisy, especially at small durations. Sums exclude setup and result collection.

| Group | IDs | Median ms before | Median ms after | p95 ms after | Sum seconds after |
|---|---:|---:|---:|---:|---:|
| Action Burst | 24,115 | 0.685 | 0.640 | 2.675 | 28.26 |
| Aura Light | 24,115 | 11.615 | 1.910 | 8.225 | 72.88 |
| Cinema Grade | 24,115 | 0.275 | 0.245 | 0.590 | 9.78 |
| Directional Streak | 24,115 | 0.205 | 0.195 | 0.495 | 8.27 |
| Glitch NG | 5,010 | 0.215 | 0.140 | 0.450 | 1.13 |
| Gradient Direction | 24,115 | 0.100 | 0.100 | 0.255 | 4.14 |
| Graphic Edge | 24,114 | 0.200 | 0.260 | 0.610 | 10.02 |
| Lens Bokeh | 24,115 | 0.230 | 0.235 | 0.680 | 10.55 |
| Motion Pulse | 24,115 | 0.055 | 0.075 | 0.195 | 3.24 |
| Prism Repeat | 24,114 | 0.715 | 0.635 | 2.635 | 27.70 |
| Retro Signal | 24,115 | 0.250 | 0.290 | 0.690 | 12.20 |
| Studio Light | 24,114 | 0.415 | 0.445 | 1.510 | 19.46 |
| Turbulent Flow | 24,115 | 0.730 | 0.605 | 2.040 | 24.89 |
| blur | 206 | 0.472 | 0.230 | 1.925 | 0.14 |
| burst | 50 | 0.863 | 1.105 | 10.085 | 0.17 |
| color | 9,287 | 0.100 | 0.055 | 0.245 | 2.26 |
| distort | 268 | 0.285 | 0.135 | 3.700 | 0.20 |
| glitch | 44 | 0.825 | 0.732 | 4.540 | 0.07 |
| key | 17 | 0.725 | 0.555 | 7.180 | 0.02 |
| light | 370 | 0.407 | 0.155 | 2.900 | 0.25 |
| motion | 65 | 0.060 | 0.045 | 0.405 | 0.01 |
| retro | 315 | 0.225 | 0.140 | 0.630 | 0.13 |

**Output checks.** Before tuning, 284,030 changed and remained visible, 20,974 were transparent and five were unchanged. After tuning, 284,033 changed and remained visible, 20,974 were transparent and two were unchanged. The three newly active IDs were Card Flip presets.

- 20,972 transparent IDs were Prism Repeat. Of these, 20,397 had repeat radii larger than the entire 48×27 diagonal. The remaining two transparent IDs outside Prism Repeat were vertical oscillators shifted by ±35.84 px. Both oscillators and Prism samples at 296 and 360 px radii gave visible changes at 960×540 with their original controls. Other transparent variants were not individually retested at that size.
- Red key had no matching color on the small source. It changed pixels with a red swatch at 960×540. Text Transform defaults to full reveal and bypasses the image benchmark. A separate program-monitor check compared 20% and 100% reveal on actual text and checked a keyframed half-turn at three positions.
- Every post-change representative image example changed pixels at its tested size. A pixel change alone cannot establish artistic quality or rule out clipping.

## Reproduce

Start Vite and run these commands at the repository root. The default sample selects one catalog entry per distinct set of patch field names plus one example per generated family. The large run adds four probes and a red swatch. Each run writes CSV to stdout. Set `URL` for another Vite port.

```sh
node qa/effect-kernel-benchmark.mjs --all > /tmp/all-effects.csv
node qa/effect-kernel-benchmark.mjs > /tmp/effects-320.csv
node qa/effect-kernel-benchmark.mjs --large > /tmp/effects-960.csv
node qa/pixel-grade-unit.mjs
node qa/pixel-grade-e2e.mjs
node qa/action-fx-unit.mjs
node qa/editor-capabilities-unit.mjs
```

The paired download `effect-kernel-benchmark.csv.gz` contains one row per ID. Empty cells indicate measurements outside the representative samples.
