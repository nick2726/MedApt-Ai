# MedAdapt AI — Statistical Analysis Methodology

Implemented in `backend/core/research_eval/metrics.py` and verified by unit tests in `research_eval/tests.py`.

## 1. Confidence Intervals for Proportions

- **Wilson Score 95% Interval (`wilson_ci`)**: Used for accepted binary accuracy to avoid normal-approximation boundary artifacts at small $N$ or extreme proportions (`[0, 1]`).
- **Non-Parametric Bootstrap (`bootstrap_proportion_ci`)**: Uses seeded deterministic resampling (`seed=42`, `500` resamples) when sample size $N \ge 2$; otherwise returns `(None, None)`.

## 2. Paired Human-AI Comparisons (`compute_collaboration_metrics`)

Cases are matched strictly by `(participantId, studyCaseId)` across conditions (`human_only` vs `static_ai`, `human_only` vs `adaptive_ai`, `static_ai` vs `adaptive_ai`, `adaptive_no_rag` vs `adaptive_ai`):

- **Exact Binomial McNemar's Test (`mcnemar_paired_test`)**: Evaluates discordant correct/incorrect pairs (`aOnlyCorrect` vs `bOnlyCorrect`) using two-sided exact binomial probabilities.
  - **Underpowered Guard**: When paired $N < 5$, returns `status='insufficient_sample_size'` and `pValue=None` (`statisticallySignificantAt05=False`), refusing to claim significance.
- **Paired Review Time Confidence Interval (`bootstrap_paired_mean_diff_ci`)**: Computes mean paired latency difference (`totalReviewMs_B - totalReviewMs_A`) and 95% bootstrap interval when $N \ge 2$.

## 3. Usability & Cognitive Workload Scoring

- **SUS (`score_sus_questionnaire`)**: Standard 10-item System Usability Scale (`1–5` Likert clamped; odd items scored `x - 1`, even items `5 - x`, scaled by `2.5` to `0–100`).
- **NASA-TLX & Subjective Trust (`compute_usability_summary`)**: Summarizes workload items and perceived trust/clarity separately with an explicit notice that perceived trust does not equal measured model reliability.
