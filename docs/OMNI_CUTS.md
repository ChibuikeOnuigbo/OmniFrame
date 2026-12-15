# OmniFrame hard-cut detector v1

In Storyboard, select a video card and click **Mark hard cuts**. The scan creates section markers on the timeline. One Undo removes the group. A rescan skips existing detector markers within one project frame to account for decoder seek jitter. It never splits clips or seeks the preview. Moving the clip later leaves timeline markers in place.

The button analyzes seekable source video up to two minutes long. It uses the clip trim and speed curve, before visual effects, transitions or compositing. An independent muted decoder samples at roughly eight frames per timeline second. Each likely boundary gets a binary search at project frame intervals. The scanner retains at most 961 RGBA thumbnails of 16 × 12 pixels, about 721 KiB plus decoder and runtime memory. It stops after a two-minute timeout or cancellation. The browser and desktop WebView use the same lazily loaded ONNX Runtime Web WASM backend with bundled weights. No footage is submitted to a service.

Rapid montages, near-identical shots, large occlusions, flashes, high motion and unusual speed curves can confuse it. Dissolves and short inserts are outside its target. Marker timing is approximate, especially with variable-frame-rate sources. Review results before using them as edit points.

## Training and conversion

The input is a four-frame window. The model classifies the middle boundary. Features describe mean RGB change, per-channel histogram distance, area changed and chroma change. Each contributes a log magnitude and ratios comparing that boundary with adjacent motion and the whole window. The training script invokes the same TypeScript feature code as Studio. It fits a standard scaler and a 16/8-unit ReLU multilayer perceptron in scikit-learn. The exporter writes the fitted scaler, matrices, biases and sigmoid to a dynamic-batch ONNX graph using opset 17. Input is float32 `features[N,12]`, output float32 `probability[N,1]`. The decision threshold is 0.8.

All examples are simulated. Seed 581 generates 16,000 windows using procedural patterns and crops of china.jpg. Seed 2198 generates 4,000 validation windows with fresh patterns and flower.jpg. The latter image never participates in fitting or early stopping. Positive windows splice two scenes. Negatives include pans, holds, occlusions, cuts one sample away, exposure changes, flashes and dissolves. Training never uses project media, online downloads or the browser test videos.

Both example photos ship with scikit-learn under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Credits follow the package's datasets/images/README.txt and linked photographer pages. The images were cropped, resized, panned, recolored, blended and used for feature extraction.

- [china.jpg, danielbuechele](https://www.flickr.com/photos/danielbuechele/6061409035/), RGB SHA-256 `e701459344fd69797154c91add3bb5d70e5ed1a61d8bed889bab3a796104698d`
- [flower.jpg, vultilion](https://www.flickr.com/photos/vultilion/6056698931/), RGB SHA-256 `3202904ed246795bf616c66d7859cd7c6080eff736c6e38dc5cc62779742033f`. The bundled README repeats the first photographer's display name here but links to vultilion.

Rebuild from the repository root with Node 24 and Python 3.12. The following are training dependencies only. Studio does not run the trainer.

```sh
python3 -m pip install numpy==2.3.5 scipy==1.17.0 Pillow==13.0.0 scikit-learn==1.8.0 onnx==1.18.0 onnxruntime==1.22.1 protobuf==5.29.5
OPENBLAS_NUM_THREADS=1 python3 scripts/python/train_cuts.py
```

## Verification

The browser regression uses the repository's pinned Chromium and FFmpeg to exercise cancellation, deferred model loading, a nonzero clip start and in-point, marker placement, playhead preservation, rescanning, undo, redo and project reopening. It generates a local WebM montage by default. Optional positional inputs replace the generated shots with the first two seconds of each of four video files.

```sh
npm run dev -- --port 5173 --strictPort
# In another terminal
URL=http://127.0.0.1:5173/#studio node qa/shot-detection-e2e.mjs
```

The fitted model has 1,929 bytes and SHA-256 `1949b6f9951941205171f662d3935a05f085a52ac8942aa74211ca00933ba66e`. The training set contained 4,757 cuts. After 81 epochs, the CPU ONNX Runtime comparison across all validation windows differed from scikit-learn by at most 1.79 × 10⁻⁷ in score.

| Simulated validation | Count |
| --- | ---: |
| Correct cut | 1,035 |
| False cut | 42 |
| Missed cut | 144 |
| Correct non-cut | 2,779 |

This gives 96.10% precision and 87.79% recall on simulated windows. Natural footage has different motion, editing patterns and cut prevalence.

The three additional browser checks used the first two seconds from each of these [Pexels-licensed](https://www.pexels.com/license/) videos in order, resized to 320 × 180 at 30 fps and encoded together as VP8 WebM. Source files remain external. The first sequence helped identify weaknesses in the initial simulated data. The second and third used fresh footage after the final model was fitted.

1. [Forest by Ruvim M](https://www.pexels.com/video/video-of-forest-1448735/), [night drive by Claudio Superclaudioo](https://www.pexels.com/video/dynamic-night-highway-drive-time-lapse-28924398/), [runner by HTJ Media Advertising](https://www.pexels.com/video/a-man-running-on-a-beach-at-sunset-28473079/), [waves by Ne Hayaldesin](https://www.pexels.com/video/dynamic-ocean-waves-captured-from-above-29285421/)
2. [Runner by Eduardo Holanda](https://www.pexels.com/video/active-jogger-running-outdoors-by-the-sea-31939568/), [waves by Malcoln Oliveira](https://www.pexels.com/video/aerial-view-of-waves-crashing-on-rocky-beach-33762472/), [night drive by William Bradshaw](https://www.pexels.com/video/night-drive-through-empty-urban-streets-34680571/), [waves by Artem Stoliar](https://www.pexels.com/video/aerial-view-of-turbulent-ocean-waves-crashing-30548481/)
3. [Waves by Mikhail Nilov](https://www.pexels.com/video/aerial-shot-of-waves-on-the-seashore-6981297/), [traffic by Bhullar Graphic](https://www.pexels.com/video/nighttime-traffic-on-wet-urban-road-30727273/), [coast by Salva F. Ayala](https://www.pexels.com/video/4k-drone-mediterraneo-15226109/), [runner by Salim Da](https://www.pexels.com/video/dramatic-silhouette-jogging-at-sunrise-34997644/)

All four browser fixtures have cuts at source times 2, 4 and 6 seconds. The test places the clip at 3 seconds and trims 0.4 seconds from its start. With the shipped eight samples per second and a tolerance of one project frame, the generated sequence had all three markers at 4.6, 6.6 and 8.6 seconds. The first two stock sequences missed the first and last cut respectively, failing the strict all-cuts assertion. The third stock sequence detected all three one frame later than the target times. No extra markers were observed on these four fixtures. Seven of nine stock boundaries is a small diagnostic result. It does not establish accuracy across arbitrary footage. Use `--measure` before custom filenames to report misses and extras while still checking the editing workflow. Only the browser was exercised here.
