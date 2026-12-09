# MedAdapt AI — Cost & Scalability Analysis

> **Explicit Disclosure**: Cost and daily throughput figures below are **configurable mathematical projections** derived from measured local CPU pipeline latency (`2.82838 s/analysis`) and explicit token pricing assumptions. High-volume workloads (`100`–`10,000` daily analyses) have **NOT been load-tested**.

## 1. Baseline Pricing & Resource Assumptions (`performance_and_cost.py`)

- `measuredPipelineSecondsPerAnalysis`: `2.82838 s`
- `computeCostPerCpuHourUsd`: `\$0.045 / CPU-hour`
- `embeddingCostPer1kTokensUsd`: `\$0.0` (deterministic local embeddings)
- Optional External LLM Copilot assumptions: `850` input tokens/turn (`\$0.00015 / 1K`), `250` output tokens/turn (`\$0.0006 / 1K`), `2.0` Copilot turns/analysis
- `storageMbPerAnalysisMetadata`: `0.08 MB`

## 2. Per-Analysis & Projected Daily Workload Estimates (`phase5_benchmark_report.json`)

- **Unit Cost (Local Deterministic Fallback)**: `\$0.000035` per analysis
- **Unit Cost (With Optional External LLM Copilot)**: `\$0.00059` per analysis (`\$0.000277` per Copilot turn)

| Daily Analyses | Monthly Analyses | Est. CPU Hours / Day | Est. Metadata Storage / Day | Projected Daily Cost (Local Fallback) | Projected Daily Cost (With External LLM) | Load-Tested? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `100` | `3,000` | `0.08 hrs` | `8.0 MB` | `\$0.0035` | `\$0.059` | `No (simulated_projection_not_load_tested)` |
| `1,000` | `30,000` | `0.79 hrs` | `80.0 MB` | `\$0.0354` | `\$0.5904` | `No (simulated_projection_not_load_tested)` |
| `10,000` | `300,000` | `7.86 hrs` | `800.0 MB` | `\$0.3535` | `\$5.9035` | `No (simulated_projection_not_load_tested)` |

## 3. Primary Scalability Bottlenecks Observed

1. **Grad-CAM Generation (`2,273.78 ms` mean)**: Accounts for ~80% of single-request CPU imaging latency; scaling beyond ~1,000/day benefits from asynchronous task workers and optional caching or GPU acceleration.
2. **Cold Model Initialization (`23.65 s`)**: Requires singleton preloading (`ModelLoader.get_instance().load_model()`) at worker startup rather than per-request loading.
3. **SQLite Write Concurrency**: Local dev SQLite (`db.sqlite3`) is suitable for prototype experiments; multi-worker deployment requires PostgreSQL + PgVector.
