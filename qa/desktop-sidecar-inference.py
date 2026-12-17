"""Exercise the real Rust/Python pipes without a running Tauri webview."""
import argparse
import base64
import filecmp
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import cv2
import numpy as np
import soundfile as sf

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--resources", type=Path, help="Check the models and scripts from an extracted build")
args = parser.parse_args()
crate = Path(__file__).resolve().parents[1] / "src-tauri"
resources = json.loads((crate / "tauri.conf.json").read_text())["bundle"]["resources"]
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    staged = 0
    converted = 0
    for pattern, target in resources.items():
        for src in crate.glob(pattern):
            dest = root / target / src.name if target.endswith("/") else root / target
            source = src
            if args.resources:
                packaged = args.resources / dest.relative_to(root)
                if src.name == "u2netp.onnx" and not packaged.exists():
                    continue  # Optional local weights are omitted from redistribution.
                if not packaged.is_file():
                    raise FileNotFoundError(packaged)
                source = packaged
            dest.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(source, dest)
            if args.resources and not filecmp.cmp(src, dest, shallow=False):
                # Windows runners can check out text with CRLF. Test the
                # packaged bytes in place and keep binary comparisons exact.
                if src.suffix not in {".json", ".py"} or (
                    src.read_bytes().replace(b"\r\n", b"\n")
                    != dest.read_bytes().replace(b"\r\n", b"\n")
                ):
                    raise ValueError(f"Package differs from the checkout at {packaged}")
                converted += 1
            staged += 1
    if args.resources:
        print("PASS", staged, "resources match the checkout in", args.resources,
              "with", converted, "line-ending differences")
    # A malicious launch directory must never control the chosen sidecar.
    launch = root / "untrusted"
    (launch / "scripts/python").mkdir(parents=True)
    for name in ("denoise_onnx.py", "roto_onnx.py"):
        (launch / "scripts/python" / name).write_text("raise RuntimeError('wrong script')")

    harness = Path(__file__).resolve().with_name("desktop-sidecar-runner.rs")
    runner = root / ("check.exe" if os.name == "nt" else "check")
    subprocess.run(["rustc", "--edition=2021", "--cfg", "dev", harness, "-o", runner],
                   env=dict(os.environ, CARGO_MANIFEST_DIR=str(crate)), check=True)

    audio = np.sin(2 * np.pi * 440 * np.arange(8192) / 16000) * 0.5
    wav = io.BytesIO()
    sf.write(wav, audio, 16000, format="WAV")
    frame = np.zeros((72, 128, 3), np.uint8)
    cv2.circle(frame, (50, 30), 25, (80, 120, 230), -1)
    png = cv2.imencode(".png", frame)[1].tobytes()
    models = sorted((crate.parent / "public/models").glob("omni-roto-*.onnx"))
    assert len(models) == 4
    for mode in ([root] if args.resources else ["dev", root]):
        model_dir = crate.parent / "public/models" if mode == "dev" else root / "models"
        optional = model_dir / "u2netp.onnx"
        run_models = models + ([optional] if optional.exists() else [])
        result = subprocess.check_output([runner, mode], cwd=launch, input=wav.getvalue())
        denoised, rate = sf.read(io.BytesIO(result))
        assert rate == 16000 and denoised.shape == audio.shape
        assert np.isfinite(denoised).all() and np.max(np.abs(denoised - audio)) > .001
        for model in run_models:
            result = subprocess.check_output([runner, mode, model.name], cwd=launch, input=png)
            mask = cv2.imdecode(np.frombuffer(base64.b64decode(result), np.uint8), 0)
            assert mask.shape == frame.shape[:2] and np.ptp(mask) > 0
        print("PASS", args.resources or mode, "denoise and", [m.name for m in run_models])
