"""Measure cached and reconstructed normals on the Landscape renderer via EGL."""
import argparse
import json
import math
import os
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageStat

HERE = Path(__file__).resolve().parent
MODES = ('arc', 'geometry')
VARIANTS = ('cached', 'inline')


def summarize(blocks):
    frames = sorted(value for block in blocks for value in block)
    return {
        'p50ms': round(statistics.median(frames), 2),
        'p95ms': round(frames[math.ceil(0.95 * len(frames)) - 1], 2),
        'meanMs': round(statistics.mean(frames), 2),
        'frames': len(frames),
        'blockP50': [round(statistics.median(block), 2) for block in blocks],
    }


def compare_images(directory, mode, frame):
    images = []
    for name in VARIANTS:
        with Image.open(directory / f'{name}-{mode}-0-{frame}.png') as image:
            rgba = image.convert('RGBA')
        lo, hi = rgba.getchannel('A').getextrema()
        if lo == hi:
            raise RuntimeError(f'{name}-{mode}: uniform overlay alpha {lo}')
        images.append(rgba)
    delta = ImageChops.difference(*images)
    return {'frame': frame, 'maxAbs': max(pair[1] for pair in delta.getextrema()),
            'rgbaMAE': round(statistics.mean(ImageStat.Stat(delta).mean), 5)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='directory for captures and timings')
    parser.add_argument('--source', type=Path, default=HERE.parents[3] / 'packages/landscape/src',
                        help='directory containing renderer.js, shaders.js and sampling.js')
    parser.add_argument('--repeats', type=int, default=2)
    args = parser.parse_args()
    if args.repeats < 1:
        parser.error('repeats must be at least one')
    source, out = args.source.resolve(), args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, EGL_PLATFORM='surfaceless', LP_NUM_THREADS='4', LIBGL_ALWAYS_SOFTWARE='true')
    with tempfile.TemporaryDirectory() as working:
        temp = Path(working)
        alt = temp / 'inline'
        subprocess.run(['node', HERE / 'variant.mjs', source, alt], check=True, env=env)
        for name, directory in [('cached', source), ('inline', alt)]:
            for mode in MODES:
                subprocess.run(['node', HERE / 'trace.mjs', directory, mode, temp / f'{name}-{mode}.json'],
                               check=True, env=env)
        for rep in range(args.repeats):
            order = VARIANTS if rep % 2 == 0 else VARIANTS[::-1]
            for mode in MODES:
                for name in order:
                    subprocess.run([sys.executable, HERE / 'replay.py', temp / f'{name}-{mode}.json',
                                    out / f'{name}-{mode}-{rep}'], check=True, env=env)

    report = {}
    for mode in MODES:
        results = {}
        for name in VARIANTS:
            blocks = [json.loads((out / f'{name}-{mode}-{i}.json').read_text()) for i in range(args.repeats)]
            results[name] = summarize(blocks)
        results['images'] = [compare_images(out, mode, frame) for frame in (48, 60, 72)]
        report[mode] = results
    result = json.dumps(report, indent=2)
    (out / 'report.json').write_text(result + '\n')
    print(result)


if __name__ == '__main__':
    main()
