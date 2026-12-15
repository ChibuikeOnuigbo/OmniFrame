"""Exercise the real Rust/Python pipes without a running Tauri webview."""
import base64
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

crate = Path(__file__).resolve().parents[1] / "src-tauri"
resources = json.loads((crate / "tauri.conf.json").read_text())["bundle"]["resources"]
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    for pattern, target in resources.items():
        for src in crate.glob(pattern):
            dest = root / target / src.name if target.endswith("/") else root / target
            dest.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(src, dest)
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
    if (crate.parent / "public/models/u2netp.onnx").exists():
        models.append(crate.parent / "public/models/u2netp.onnx")
    for mode in ("dev", root):
        result = subprocess.check_output([runner, mode], cwd=launch, input=wav.getvalue())
        denoised, rate = sf.read(io.BytesIO(result))
        assert rate == 16000 and denoised.shape == audio.shape
        assert np.isfinite(denoised).all() and np.max(np.abs(denoised - audio)) > .001
        for model in models:
            result = subprocess.check_output([runner, mode, model.name], cwd=launch, input=png)
            mask = cv2.imdecode(np.frombuffer(base64.b64decode(result), np.uint8), 0)
            assert mask.shape == frame.shape[:2] and np.ptp(mask) > 0
        print("PASS", mode, "denoise and", [m.name for m in models])
