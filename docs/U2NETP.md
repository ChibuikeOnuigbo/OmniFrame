# U²-NetP in RotoMask

U²-NetP predicts the most visually prominent foreground region in a single image. RotoMask uses clicks to keep or exclude connected parts of that mask. For a specific object in a crowded scene, try the prompt-based SAM Mobile option.

## Install for local use

1. Run `npm run fetch:u2netp` at the repository root. On Windows, `py -3 scripts/python/fetch_u2netp.py` also works. The Python 3 downloader verifies the file before writing `public/models/u2netp.onnx`. It accepts an existing verified file and refuses to overwrite a different file.
2. Start Vite or the [desktop editor](DESKTOP.md). Desktop CPU inference needs Python, NumPy, OpenCV and ONNX Runtime. The browser runs the same ONNX graph with ONNX Runtime Web and WebAssembly.
3. Select a clip, then open **OmniFrame → Roto → Segmentation Model → Catalog → U²-NetP · Local** and press **Load Model**. Add a foreground click and inspect the outline before applying it. The load button prepares the web session. A desktop segmentation request tries the Python sidecar first, then falls back to WebAssembly on failure.

If the app was built without the model, use **Import** to select the downloaded ONNX file. A file import uses WebAssembly and stays in the current editing session. Neither path uploads the input frames.

## Source and distribution

**Check before publishing.** Git ignores the downloaded model. Vite serves files in `public/` and copies them into `dist/`, and Tauri packages `public/models/*.onnx` as resources. A local build after installation includes U²-NetP. Unless you have verified redistribution rights, move `public/models/u2netp.onnx` outside the checkout before making a shared build. Rebuild and verify the deployment or installer contents before sharing. A clean checkout omits these weights.

- [Xuebin Qin and colleagues' U²-Net project](https://github.com/xuebinqin/U-2-Net) publishes the portable U²-NetP architecture and links to pretrained weights. The repository has an [Apache 2.0 license](https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE).
- [rembg release v0.0.0](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) supplies the ONNX file as downloaded. OmniFrame uses this graph unchanged. [rembg's code license](https://github.com/danielgatis/rembg/blob/main/LICENSE.txt) is MIT. These project licenses do not establish a separate redistribution grant for the ONNX weights. Keep the weights out of shared releases unless you have confirmed redistribution rights.
- File size is 4,574,861 bytes. SHA-256 is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`. Its MD5 matches [rembg's published checksum](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py) of `8e83ca70e441ab06c318d82300c84806`.

## Model contract and regression check

The input is RGB float32 at `[1,3,320,320]`. Following [rembg's normalization](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py), both runners divide resized RGB by the maximum channel value in that image, guarding zero. They subtract the channel means `[0.485, 0.456, 0.406]` and divide by `[0.229, 0.224, 0.225]`. The first output (`1959`) is the fused prediction. Both runners min-max normalize that map before RotoMask thresholds and feathers it. The other six outputs are auxiliary predictions. Canvas resampling, OpenCV resizing and the sidecar's 8-bit PNG encoding can yield small edge differences.

With a fresh Vite server on port 5173 and the desktop Python dependencies installed, run `node qa/roto-u2netp-e2e.mjs`. Override `URL` or `PYTHON` if needed. The test exercises the Studio picker and calls the Python sidecar via a simulated Tauri bridge with WASM fallback disabled for that step. It writes source and mask PNGs to a temporary directory. It does not launch a Tauri window.

| Repository fixture | Browser vs. Python mask IoU | Visual review |
| --- | ---: | --- |
| portrait.jpg, 320 × 480 | 0.9985 | Head and shoulders retained. Small gaps at the ears and soft hair outline. |
| pexels-car.jpg, center crop 400 × 300 | 0.9953 | Both masks miss part of the dark lower body of the car. |

IoU measures agreement between the two masks thresholded at 128. The photos have no labeled reference masks. These numbers cannot measure segmentation accuracy or video tracking quality.
