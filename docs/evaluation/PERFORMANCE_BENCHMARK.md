# MedAdapt AI — System Performance Benchmark Report

## 1. Test Environment (`phase5_benchmark_report.json`)

- **Operating System**: `Windows-10-10.0.26300-SP0`
- **Python**: `3.11.6`
- **Hardware**: `12` CPU cores, `gpuAvailable: false` (CPU-only execution)

## 2. Phase 5 Backend Stage Latency Percentiles (20 Iterations)

Measured via `run_system_performance_benchmark(iterations=20)` (`research_eval/performance_and_cost.py`):

- **Throughput (combined DB + RAG + Adaptive Policy + Guardrail loop)**: `37.32 ops/sec`
- **Error Rate**: `0.0%`
- **Python Traced Incremental Memory (`tracemalloc`)**: `0.22 MB` current, `0.461 MB` peak during the 20-iteration benchmark loop.

| Component | Mean (ms) | Median (ms) | P95 (ms) | P99 (ms) |
| :--- | :--- | :--- | :--- | :--- |
| `databaseQuery` | `2.938` | `2.293` | `3.792` | `11.311` |
| `bm25Retrieval` | `1.133` | `0.975` | `1.89` | `2.0` |
| `vectorRetrieval` | `2.575` | `2.4` | `3.75` | `5.17` |
| `reranking` | `1.78` | `1.63` | `2.75` | `3.02` |
| `ragEndToEnd` | `23.589` | `21.867` | `35.184` | `39.938` |
| `adaptivePolicy` | `0.117` | `0.101` | `0.178` | `0.267` |
| `guardrailCheck` | `0.093` | `0.07` | `0.223` | `0.224` |

## 3. CPU Imaging Pipeline Reference Telemetry (`benchmark_report.json` embedded reference)

- **Cold Model Load**: `23,652.23 ms` (`~23.65 s` one-time startup)
- **Mean Stage Latencies (4 sample assets)**:
  - `qualityGuardianMean`: `188.03 ms`
  - `preprocessingMean`: `16.78 ms`
  - `warmInferenceMean`: `63.02 ms`
  - `mcDropoutUncertaintyMean` (12 passes): `286.78 ms`
  - `explainabilityBundleMean` (Grad-CAM): `2,273.78 ms` (`80.4%` of end-to-end imaging runtime)
  - `endToEndMean`: `2,828.38 ms` (`~2.83 s`)
- **Concurrent Requests (`8` requests across `4` worker threads)**: `572.0 ms` total wall time (`278.62 ms` per request mean).
- **Traced Peak Python Memory (Imaging + TF Model)**: `214.4 MB` after load -> `245.56 MB` after pipeline benchmarks.
