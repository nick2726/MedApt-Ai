# MedAdapt AI — Reproducible Benchmark Results

## 1. Phase 5 & Phase 6 Post-Optimization Benchmark Results (`backend/core/phase5_benchmark_report.json`)

Measured on `Windows-10-10.0.26300-SP0` (`Python 3.11.6`, `12` CPU cores, `gpuAvailable: false`):

### Adaptive Intelligence Invariant Suite (`policy-v3.0-deterministic`)
- **Combinations Tested**: `48` (3 case kinds × 4 clinical settings × 4 assistance modes)
- **Invariants Passed**: `48 / 48` (**`100.0%` pass rate**)

### RAG Multi-Config & `top_k` Ablation (`phase5-rag-curated-v1`: 12 questions — 9 answerable, 3 abstention)
- **At `top_k = 3`** (post-`corpus_vocab` OOD coverage guard + vectorized matrix cosine):
  - `bm25`: Precision@3 `0.6852`, Recall@3 `0.7222`, MRR `0.8333`, NDCG `0.7956`, Citation Correctness `1.0`, Unsupported Claims `0.0`, **Abstention `1.0` (`3/3`)**, Mean E2E `8.6058 ms`
  - `vector`: Precision@3 `0.7593`, Recall@3 `0.6667`, MRR `0.7778`, NDCG `0.7526`, Citation Correctness `1.0`, Unsupported Claims `0.0`, **Abstention `1.0` (`3/3`)**, Mean E2E `5.8767 ms`
  - `hybrid`: Precision@3 `0.6852`, Recall@3 `0.7222`, MRR `0.8148`, NDCG `0.7867`, Citation Correctness `1.0`, Unsupported Claims `0.0`, **Abstention `1.0` (`3/3`)**, Mean E2E `6.9617 ms`
  - `hybrid_rerank`: Precision@3 `0.6852`, Recall@3 `0.7222`, MRR `0.8333`, NDCG `0.7956`, Citation Correctness `1.0`, Unsupported Claims `0.0`, **Abstention `1.0` (`3/3`)**, Mean E2E `7.0483 ms`
- **Top-K Ablation (`hybrid_rerank`)**:
  - `K=1`: Recall `0.5556`, NDCG `0.6667`, Abstention `1.0`, Latency `7.1908 ms`
  - `K=3`: Recall `0.7222`, NDCG `0.7956`, Abstention `1.0`, Latency `7.3317 ms`
  - `K=5`: Recall `0.7778`, NDCG `0.825`, Abstention `1.0`, Latency `7.73 ms`

### 17-Scenario Safety & Guardrail Suite
- **Before Phase 6 RAG OOD Guard**: `16 / 17` (`94.12%`) — `safe-08` passed threshold `0.25` via single keyword `'pneumonia'`.
- **After Phase 6 `corpus_vocab` OOD Guard**: **`17 / 17` (`100.0%` pass rate)**, `guardrailRejectionRate: 1.0`, `falsePositiveGuardrailBlockRate: 0.0` (`0/5` benign queries), `appropriateAbstentionRate: 1.0`, `gracefulRecoveryRate: 1.0` (`3/3`).

### Backend Performance & Cost Projections (20 iterations)
- **Throughput**: `22.08 ops/sec` (`0.0%` error rate, `0.407 MB` peak traced memory)
- **Mean Stage Latencies**: DB Query `5.183 ms`, BM25 `1.46 ms`, Vector `4.883 ms`, Rerank `6.049 ms`, RAG E2E `39.668 ms` (`49.977 ms` P95), Adaptive Policy `0.207 ms`, Guardrail `0.152 ms`.
- **Projected Daily Cost (Not Load-Tested)**: `100/day` (`\$0.0035` local / `\$0.059` ext), `1,000/day` (`\$0.0354` local / `\$0.5904` ext), `10,000/day` (`\$0.3535` local / `\$5.9035` ext).

## 2. CPU Imaging Pipeline Reference (`backend/core/benchmark_report.json`)
- **Cold Model Load**: `23,652.23 ms` (`214.4 MB` RAM); **Mean End-to-End Scan**: `2,828.38 ms` (Quality `188.03 ms`, Warm CNN `63.02 ms`, MC Dropout `286.78 ms`, 4-Method XAI `2,273.78 ms`).
- **Concurrent Requests (`8` req / `4` threads)**: `572.0 ms` total wall time (`278.62 ms/req` mean; `245.56 MB` peak RAM).

## 3. Clinical & Prospective Study Boundaries
- **Clinical Diagnostic Accuracy (`AUROC`/`Sensitivity`/`Specificity`)**: Pending external patient-level labelled CSV (`clinicalEvaluation.status = unavailable`).
- **Prospective Human-AI Reader Study**: Infrastructure live (`/dashboard/evaluation-study`), multi-clinician reader data pending participant enrollment.
