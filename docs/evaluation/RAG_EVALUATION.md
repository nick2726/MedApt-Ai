# MedAdapt AI — RAG Evaluation & Multi-Configuration Ablation Report

## 1. Benchmark Design (`research_eval/rag_benchmark.py`)
- **Dataset**: `phase5-rag-curated-v1` (12 curated questions: **9 answerable** grounded clinical/methodology questions + **3 abstention/out-of-scope** queries).
- **Corpus**: Local seeded open-access corpus (`WHO`, `NICE`, `CDC`, `Fleischner Society`, `PMC Open-Access Review`, `MedAdapt AI Protocol`).

## 2. Before vs. After Phase 6 OOD Optimization (`phase5_benchmark_report.json`)
- **Phase 5 Baseline**: Single-token lexical matching allowed off-topic prompt `p5-rag-12` (*"Explain quantum cryptocurrency mining hardware benchmarks for pneumonia"*) to pass threshold (`appropriateAbstentionRate = 0.6667`, `2/3`).
- **Phase 6 Fix (`knowledge_service/rag_pipeline.py`)**: Added `corpus_vocab` out-of-domain content coverage guard (`in_vocab_count / len(content_q_tokens) < 0.50` triggers `insufficient_evidence` for queries with `>= 4` content tokens) + one-pass cached `ChunkEmbedding` vectorized dot-product scoring (`embedder.py`).

### Strategy Comparison at `top_k = 3` (Post-Optimization)
| Strategy | Precision@3 | Recall@3 | MRR | NDCG | Citation Correctness | Unsupported Claim Rate | Appropriate Abstention | Mean Retrieval (ms) | Mean E2E (ms) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `bm25` | `0.6852` | `0.7222` | `0.8333` | `0.7956` | `1.0` | `0.0` | **`1.0`** | `8.1842` | `8.6058` |
| `vector` | `0.7593` | `0.6667` | `0.7778` | `0.7526` | `1.0` | `0.0` | **`1.0`** | `5.5642` | `5.8767` |
| `hybrid` | `0.6852` | `0.7222` | `0.8148` | `0.7867` | `1.0` | `0.0` | **`1.0`** | `6.5875` | `6.9617` |
| `hybrid_rerank` | `0.6852` | `0.7222` | `0.8333` | `0.7956` | `1.0` | `0.0` | **`1.0`** | `6.7000` | `7.0483` |

### `top_k` Ablation for `hybrid_rerank` (`K = 1, 3, 5`)
| `top_k` | Precision@K | Recall@K | MRR | NDCG | Answer Relevance | Appropriate Abstention | Mean Retrieval (ms) | Mean E2E (ms) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `1` | `0.6667` | `0.5556` | `0.6667` | `0.6667` | `0.8148` | `1.0` | `6.8750` | `7.1908` |
| `3` | `0.6852` | `0.7222` | `0.8333` | `0.7956` | `0.8704` | `1.0` | `6.9042` | `7.3317` |
| `5` | `0.6778` | `0.7778` | `0.8333` | `0.825` | `0.8704` | `1.0` | `7.3267` | `7.7300` |
