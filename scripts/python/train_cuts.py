"""Rebuild the local hard-cut classifier. See docs/OMNI_CUTS.md for credits and reproduction."""
import hashlib
from pathlib import Path
import subprocess

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
from PIL import Image
from sklearn.datasets import load_sample_image
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/models/omni-cuts-v1.onnx'
H, W = 12, 16
# Execute the editor's exact feature extractor on the generated RGBA windows.
EXTRACT = """
import {readFileSync} from 'node:fs'
import {shotFeatures, SHOT_WIDTH, SHOT_HEIGHT} from './src/lib/shotFeatures.ts'
const rgba = new Uint8ClampedArray(readFileSync(0)), size = SHOT_WIDTH * SHOT_HEIGHT * 4
if (rgba.length % (size * 4)) throw Error('Invalid frame size')
const results = []
for (let i = 0; i < rgba.length; i += 4 * size) {
  results.push(shotFeatures(...[0,1,2,3].map(j => rgba.subarray(i + j * size, i + (j + 1) * size))))
}
process.stdout.write(Buffer.from(new Float32Array(results.flat()).buffer))
"""


def dataset(photo, seed, count):
    rng = np.random.default_rng(seed)
    image = load_sample_image(photo)
    print(photo, 'RGB sha256', hashlib.sha256(image.tobytes()).hexdigest())

    photos = []
    for _ in range(180):
        w = rng.integers(64, min(300, image.shape[0]))
        y, x = (rng.integers(0, dim - w) for dim in image.shape[:2])
        photos.append(Image.fromarray(image[y:y+w, x:x+w]).resize((W+16, H+16), Image.Resampling.BILINEAR))

    def scene():
        # A two-frame margin permits camera pans between samples.
        size = (W + 16, H + 16)
        kind = rng.integers(10)
        if kind < 4:
            source = photos[rng.integers(len(photos))]
        elif kind == 4:
            # Saturated graphic patterns and hard-edged title plates.
            bars = rng.integers(0, 2, (rng.integers(1, 4), rng.integers(1, 10), 3), dtype=np.uint8)
            return np.array(Image.fromarray(bars * 255).resize(size, Image.Resampling.NEAREST), dtype=float)
        else:
            n = rng.choice([1, 2, 3, 6, 12, 28])
            source = Image.fromarray(rng.integers(0, 256, (n, n, 3), dtype=np.uint8))
        rgb = np.array(source.resize(size, Image.Resampling.BILINEAR), dtype=float)
        # Natural scenes often have more luminance variation than chroma.
        rgb = rgb * rng.uniform(.4, 1.3) + rng.uniform(-40, 40, 3)
        mono = rgb.mean(axis=2, keepdims=True)
        return mono + (rgb - mono) * rng.choice([0, .1, .25, .6, 1])

    def moving():
        source = scene()
        dy, dx = rng.integers(-2, 3, 2) if rng.random() < .55 else (0, 0)
        return np.stack([source[8+i*dy:8+i*dy+H, 8+i*dx:8+i*dx+W] for i in range(-1, 3)])

    def window(case):
        frames = moving()
        if case <= 2:  # cut
            frames[2:] = moving()[2:]
            if rng.random() < .25:
                frames = frames.mean(axis=3, keepdims=True).repeat(3, axis=3)
        elif case == 3:  # gradual dissolve
            blend = np.linspace(0, 1, 4)[:, None, None, None]
            frames = frames * (1 - blend) + moving() * blend
        elif case == 4:  # transient exposure change
            frames[rng.integers(1, 3)] += rng.uniform(-200, 200)
        elif case == 5:  # local occlusion
            x = rng.integers(W // 2)
            frames[2:, :, x:x+W//3] = rng.uniform(0, 255, 3)
        elif case == 6:  # cut one sample away
            i = rng.choice([0, 3])
            frames[i] = moving()[i]
        elif case == 7:  # exposure ramp
            frames += np.arange(4)[:, None, None, None] * rng.uniform(-70, 70)
        # Remaining cases contain camera motion, noise or a held shot.
        frames += rng.normal(0, rng.uniform(0, 6), frames.shape)
        if rng.random() < .1:
            frames[0] = frames[1]
        if rng.random() < .1:
            frames[3] = frames[2]
        return frames.clip(0, 255)

    cases = rng.integers(10, size=count)
    rgba = np.full((count, 4, H, W, 4), 255, dtype=np.uint8)
    for i, case in enumerate(cases):
        rgba[i, ..., :3] = window(case)
    buf = subprocess.check_output(['node', '--experimental-strip-types', '--input-type=module', '-e', EXTRACT],
                                  cwd=ROOT, input=rgba.tobytes())
    return np.frombuffer(buf, np.float32).reshape(count, -1), cases <= 2


def export(model, norm):
    # Translate the fitted scaler and MLP to standard opset 17 operators.
    weights = []
    nodes = []

    def weight(name, data):
        weights.append(numpy_helper.from_array(data.astype(np.float32), name))
        return name

    nodes.append(helper.make_node('Sub', ['features', weight('mean', norm.mean_)], ['centered']))
    nodes.append(helper.make_node('Div', ['centered', weight('scale', norm.scale_)], ['normalized']))
    source = 'normalized'
    for i, (matrix, bias) in enumerate(zip(model.coefs_, model.intercepts_)):
        last = i == len(model.coefs_) - 1
        dest = 'probability' if last else f'h{i}'
        args = [source, weight(f'w{i}', matrix), weight(f'b{i}', bias)]
        nodes.append(helper.make_node('Gemm', args, [f'z{i}']))
        nodes.append(helper.make_node('Sigmoid' if last else 'Relu', [f'z{i}'], [dest]))
        source = dest
    graph = helper.make_graph(nodes, 'OmniCuts',
        [helper.make_tensor_value_info('features', TensorProto.FLOAT, ['batch', model.n_features_in_])],
        [helper.make_tensor_value_info('probability', TensorProto.FLOAT, ['batch', 1])], weights)
    network = helper.make_model(graph, producer_name='OmniFrame', ir_version=9,
                                opset_imports=[helper.make_opsetid('', 17)])
    onnx.checker.check_model(network)
    return network.SerializeToString()


if __name__ == '__main__':
    x, y = dataset('china.jpg', 581, 16000)
    xt, yt = dataset('flower.jpg', 2198, 4000)
    norm = StandardScaler().fit(x)
    net = MLPClassifier((16, 8), max_iter=120, random_state=432, early_stopping=True,
                        n_iter_no_change=12).fit(norm.transform(x), y)
    data = export(net, norm)
    session = ort.InferenceSession(data, providers=['CPUExecutionProvider'])
    scores = session.run(None, {'features': xt})[0].ravel()
    delta = np.max(np.abs(scores - net.predict_proba(norm.transform(xt))[:, 1]))
    predictions = scores >= .8
    tp, fp = np.sum(predictions & yt), np.sum(predictions & ~yt)
    print(f'{y.sum()} train cuts, {yt.sum()} test cuts, {net.n_iter_} epochs')
    print(f'{tp=} {fp=} precision={tp/predictions.sum():.5f} recall={tp/yt.sum():.5f} {delta=}')
    assert delta < 1e-4 and tp / predictions.sum() > .94 and tp / yt.sum() > .70
    OUT.write_bytes(data)
    print(OUT, len(data), hashlib.sha256(data).hexdigest())
