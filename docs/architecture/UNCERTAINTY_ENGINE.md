# Uncertainty-Aware AI Engine & Abstention Policy

Modules: `backend/core/imaging_service/model/calibration.py` and `backend/core/imaging_service/model/uncertainty.py`.

## Probability Calibration

Three standard post-hoc binary calibration methods are implemented and evaluated via negative log-likelihood, Brier score, and 10-bin Expected Calibration Error (ECE):
1. **Temperature Scaling (`TemperatureScaler`)**: Optimizes single scalar $T \in [0.1, 10.0]$ on logits $\sigma(\text{logit}(p)/T)$.
2. **Platt Scaling (`PlattScaler`)**: Two-parameter logistic regression on logits $\sigma(a \cdot \text{logit}(p) + b)$.
3. **Isotonic Regression (`IsotonicScaler`)**: Non-parametric monotonic mapping via `sklearn.isotonic.IsotonicRegression(out_of_bounds='clip')`.

> [!WARNING]
> **Runtime Calibration Status (`unavailable`):** Because no held-out labelled validation dataset was supplied to fit and audit a calibration curve for `pneumonia_model.keras`, `apply_runtime_calibration()` returns `status: "unavailable"` and `calibratedProbability: null` at runtime. Raw sigmoid scores are never labelled as calibrated probabilities.

## Epistemic & Predictive Uncertainty (`estimate_uncertainty`)

When the active Keras model contains `Dropout` layers (the bundled CNN contains 4 `Dropout` layers: `0.1`, `0.2`, `0.2`, `0.2`), `estimate_uncertainty()` replays the model over `n_samples = 12` tiled inputs in a single vectorized batch:
- **Dropout active (`training=True`)** during forward passes to sample predictive variation.
- **BatchNormalization frozen (`training=False`)** so batch running statistics are preserved and never corrupted during inference.

Computed metrics:
- **Predictive Entropy (`predictiveEntropy`)**: Normalized binary Shannon entropy $H(\bar{p}) \in [0, 1]$ bits.
- **Expected Entropy & Mutual Information (`mutualInformation`)**: Decomposes aleatoric vs. epistemic disagreement across MC samples ($I = \max(0, H(\bar{p}) - \mathbb{E}[H(p_t)])$).
- **Epistemic Standard Deviation (`epistemicStd`)**: Standard deviation across MC Dropout probabilities.
- **Decision Boundary Margin (`decisionBoundaryMargin`)**: $|p_{\text{raw}} - 0.5|$.

Prototype screening thresholds (research operational bounds, configurable via held-out validation `derive_abstention_threshold()`):
- High uncertainty if `predictiveEntropy >= 0.85` OR `epistemicStd >= 0.12` OR `decisionBoundaryMargin < 0.10`.
- Moderate uncertainty if `predictiveEntropy >= 0.55` OR `epistemicStd >= 0.06`.

## 7-State Intelligent Abstention Policy (`evaluate_abstention_policy`)

```mermaid
flowchart TD
    IN["Inputs: Quality + Model Output + Uncertainty + Calibration"] --> Q1{"decisionState == unsupported_input?"}
    Q1 -->|Yes| S_OOD["out_of_distribution_input (abstained=true)"]
    Q1 -->|No| Q2{"quality failed or inference blocked?"}
    Q2 -->|Yes| S_UNS["unsuitable_image (abstained=true)"]
    Q2 -->|No| M1{"model_output is None?"}
    M1 -->|Yes| S_UNAV["model_unavailable (abstained=true)"]
    M1 -->|No| U1{"uncertaintyLevel == high?"}
    U1 -->|Yes| S_UNC["uncertain_finding (abstained=true -> HTTP status indeterminate)"]
    U1 -->|No| C1{"quality needs_review?"}
    C1 -->|Yes| S_REV["clinician_review_required (abstained=false, humanReviewRequired=true)"]
    C1 -->|No| S_OK["analysis_available (abstained=false, humanReviewRequired=true)"]
```

- When `policyState == 'uncertain_finding'`, the API explicitly withholds binary positive/negative predictions (`predictions: []`), returns `status: "indeterminate"`, retains `rawScore`, `uncertainty`, and `abstention.reasons`, and escalates to clinician review.
- Additionally supported by helper policy contracts: **`insufficient_evidence`** (used when supporting/citation evidence checks fail; runtime evidence module always stays explicitly `unavailable` unless retrieved from an approved corpus).
