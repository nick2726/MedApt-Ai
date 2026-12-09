"""Reproducible latency, memory, concurrency, and robustness benchmark runner.

Executes real inference, ScanQualityGuardian, MC Dropout uncertainty, and XAI
localization against the bundled Keras model and sample chest X-rays.
Reports ONLY actual measured system telemetry.
"""

from __future__ import annotations

import io
import json
import os
import statistics
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import django


def run_benchmarks() -> dict:
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
    django.setup()

    from imaging_service.model.localization import generate_grad_cam
    from imaging_service.model.model_loader import ModelLoader
    from imaging_service.model.model_predict import predict_from_tensor
    from imaging_service.model.preprocessing import preprocess_image_bytes
    from imaging_service.model.uncertainty import estimate_uncertainty
    from imaging_service.quality_guardian import ScanQualityGuardian

    asset_dir = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', '..', 'xraysetu', 'assets', 'x-ray-images')
    )
    sample_files = sorted(
        os.path.join(asset_dir, name)
        for name in os.listdir(asset_dir)
        if name.lower().endswith('.png')
    ) if os.path.isdir(asset_dir) else []

    if not sample_files:
        raise RuntimeError(f'No sample chest X-rays found in {asset_dir}.')

    tracemalloc.start()
    loader = ModelLoader.get_instance()
    loader.unload()
    t_load_start = time.perf_counter()
    model = loader.get_model()
    cold_load_ms = round((time.perf_counter() - t_load_start) * 1000, 2)
    _, load_peak_bytes = tracemalloc.get_traced_memory()

    guardian_ms = []
    preproc_ms = []
    infer_ms = []
    mc_ms = []
    xai_ms = []
    sample_outputs = []

    for path in sample_files:
        with open(path, 'rb') as handle:
            raw = handle.read()
        buf = io.BytesIO(raw)
        buf.name = os.path.basename(path)
        buf.size = len(raw)

        t0 = time.perf_counter()
        q = ScanQualityGuardian.evaluate(buf)
        q.pop('_payload', None)
        guardian_ms.append((time.perf_counter() - t0) * 1000)

        t0 = time.perf_counter()
        pre = preprocess_image_bytes(raw)
        preproc_ms.append((time.perf_counter() - t0) * 1000)

        t0 = time.perf_counter()
        pred = predict_from_tensor(pre)
        infer_ms.append((time.perf_counter() - t0) * 1000)

        t0 = time.perf_counter()
        unc = estimate_uncertainty(model, pre.tensor, pred['rawScore'])
        mc_ms.append((time.perf_counter() - t0) * 1000)

        t0 = time.perf_counter()
        buf.seek(0)
        xai = generate_grad_cam(buf, model, model_version=loader.get_model_version())
        xai_ms.append((time.perf_counter() - t0) * 1000)

        sample_outputs.append({
            'asset': os.path.basename(path),
            'qualityState': q['decisionState'],
            'rawScore': round(pred['rawScore'], 6),
            'uncertaintyLevel': unc['uncertaintyLevel'],
            'predictiveEntropy': unc['predictiveEntropy'],
            'xaiSanityPassed': xai.get('sanityCheck', {}).get('passed'),
            'xaiAgreementCosine': xai.get('sanityCheck', {}).get('methodAgreementCosine'),
        })

    # Concurrent warm inference benchmark (8 concurrent calls across 4 threads)
    with open(sample_files[0], 'rb') as handle:
        first_raw = handle.read()
    first_pre = preprocess_image_bytes(first_raw)

    def _infer_once(_):
        t0 = time.perf_counter()
        predict_from_tensor(first_pre)
        return (time.perf_counter() - t0) * 1000

    t_conc_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=4) as pool:
        conc_latencies = list(pool.map(_infer_once, range(8)))
    conc_total_ms = round((time.perf_counter() - t_conc_start) * 1000, 2)

    _, overall_peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    report = {
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'modelMetadata': loader.get_metadata(),
        'sampleCount': len(sample_files),
        'coldModelLoadMs': cold_load_ms,
        'stageLatenciesMs': {
            'qualityGuardianMean': round(statistics.mean(guardian_ms), 2),
            'preprocessingMean': round(statistics.mean(preproc_ms), 2),
            'warmInferenceMean': round(statistics.mean(infer_ms), 2),
            'mcDropoutUncertaintyMean': round(statistics.mean(mc_ms), 2),
            'explainabilityBundleMean': round(statistics.mean(xai_ms), 2),
            'endToEndMean': round(
                statistics.mean(guardian_ms)
                + statistics.mean(preproc_ms)
                + statistics.mean(infer_ms)
                + statistics.mean(mc_ms)
                + statistics.mean(xai_ms),
                2,
            ),
        },
        'concurrentInference': {
            'requests': 8,
            'workers': 4,
            'totalWallMs': conc_total_ms,
            'perRequestMeanMs': round(statistics.mean(conc_latencies), 2),
        },
        'pythonTracedPeakMemoryMb': {
            'afterModelLoad': round(load_peak_bytes / (1024 * 1024), 2),
            'afterPipelineBenchmarks': round(overall_peak_bytes / (1024 * 1024), 2),
        },
        'sampleAssetObservations': sample_outputs,
        'notes': [
            'Sample assets are unlabelled reference images; no clinical accuracy metric is claimed.',
            'Measured on CPU TensorFlow runtime in local development environment.',
        ],
    }
    return report


if __name__ == '__main__':
    output = run_benchmarks()
    out_path = os.path.join(os.path.dirname(__file__), 'benchmark_report.json')
    with open(out_path, 'w', encoding='utf-8') as handle:
        json.dump(output, handle, indent=2)
    print(json.dumps(output, indent=2))
