"""Reproducible clinical, human-AI collaboration, usability, and statistical metrics (Phase 5)."""

from __future__ import annotations

import math
import random
import statistics
from typing import Any


def wilson_ci(successes: int, total: int, z: float = 1.96) -> tuple[float | None, float | None]:
    if total <= 0:
        return None, None
    p = successes / total
    denom = 1.0 + (z * z) / total
    center = (p + (z * z) / (2 * total)) / denom
    margin = (z * math.sqrt((p * (1.0 - p) / total) + (z * z) / (4 * total * total))) / denom
    return round(max(0.0, center - margin), 4), round(min(1.0, center + margin), 4)


def bootstrap_proportion_ci(outcomes: list[int], *, seed: int = 42, n_resamples: int = 500) -> tuple[float | None, float | None]:
    if len(outcomes) < 2:
        return None, None
    rng = random.Random(seed)
    n = len(outcomes)
    means = sorted(sum(outcomes[rng.randrange(n)] for _ in range(n)) / n for _ in range(n_resamples))
    lo = means[max(0, int(0.025 * len(means)))]
    hi = means[min(len(means) - 1, int(0.975 * len(means)))]
    return round(lo, 4), round(hi, 4)


def bootstrap_paired_mean_diff_ci(
    diffs: list[float], *, seed: int = 42, n_resamples: int = 500
) -> dict[str, Any]:
    if len(diffs) < 2:
        return {'status': 'insufficient_sample_size', 'n': len(diffs), 'meanDiff': None, 'ci95Low': None, 'ci95High': None}
    rng = random.Random(seed)
    n = len(diffs)
    means = sorted(sum(diffs[rng.randrange(n)] for _ in range(n)) / n for _ in range(n_resamples))
    return {
        'status': 'computed',
        'n': n,
        'meanDiff': round(sum(diffs) / n, 4),
        'ci95Low': round(means[max(0, int(0.025 * len(means)))], 4),
        'ci95High': round(means[min(len(means) - 1, int(0.975 * len(means)))], 4),
    }


def mcnemar_paired_test(a_correct: list[bool], b_correct: list[bool]) -> dict[str, Any]:
    """Two-sided exact binomial McNemar test on paired binary correctness outcomes."""
    n = min(len(a_correct), len(b_correct))
    if n < 5:
        return {
            'status': 'insufficient_sample_size',
            'n': n,
            'bOnlyCorrect': 0,
            'aOnlyCorrect': 0,
            'pValue': None,
            'statisticallySignificantAt05': False,
        }
    a_only = sum(1 for a, b in zip(a_correct, b_correct) if a and not b)
    b_only = sum(1 for a, b in zip(a_correct, b_correct) if b and not a)
    discordant = a_only + b_only
    if discordant == 0:
        return {
            'status': 'no_discordant_pairs',
            'n': n,
            'bOnlyCorrect': 0,
            'aOnlyCorrect': 0,
            'pValue': 1.0,
            'statisticallySignificantAt05': False,
        }
    k = min(a_only, b_only)
    tail = sum(math.comb(discordant, i) for i in range(k + 1)) * (0.5 ** discordant)
    p_val = round(min(1.0, 2.0 * tail), 6)
    return {
        'status': 'computed',
        'n': n,
        'aOnlyCorrect': a_only,
        'bOnlyCorrect': b_only,
        'pValue': p_val,
        'statisticallySignificantAt05': p_val < 0.05,
    }


def compute_clinical_metrics(
    records: list[dict[str, Any]],
    *,
    dataset_version: str = 'unspecified',
    model_version: str = 'unspecified',
    evaluation_config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute binary clinical metrics without excluding abstained cases artificially.

    Each item expects:
      referenceLabel: 'positive' | 'negative' | 'unlabelled'
      predictedLabel: 'positive' | 'negative' | 'indeterminate' | None
      score: float | None
    """
    labelled = [r for r in records if r.get('referenceLabel') in {'positive', 'negative'}]
    missing_obs = sum(1 for r in labelled if not r.get('predictedLabel'))
    abstained = [r for r in labelled if r.get('predictedLabel') == 'indeterminate']
    accepted = [r for r in labelled if r.get('predictedLabel') in {'positive', 'negative'}]

    tp = sum(1 for r in accepted if r['referenceLabel'] == 'positive' and r['predictedLabel'] == 'positive')
    tn = sum(1 for r in accepted if r['referenceLabel'] == 'negative' and r['predictedLabel'] == 'negative')
    fp = sum(1 for r in accepted if r['referenceLabel'] == 'negative' and r['predictedLabel'] == 'positive')
    fn = sum(1 for r in accepted if r['referenceLabel'] == 'positive' and r['predictedLabel'] == 'negative')

    total_eval = len(labelled)
    acc_accepted = (tp + tn) / len(accepted) if accepted else None
    overall_acc_abstention_error = (tp + tn) / total_eval if total_eval else None
    sensitivity = tp / (tp + fn) if (tp + fn) else None
    specificity = tn / (tn + fp) if (tn + fp) else None
    precision = tp / (tp + fp) if (tp + fp) else None
    recall = sensitivity
    f1 = (2 * precision * recall / (precision + recall)) if (precision is not None and recall is not None and (precision + recall) > 0) else None
    fpr = fp / (fp + tn) if (fp + tn) else None
    fnr = fn / (fn + tp) if (fn + tp) else None
    balanced_acc = (
        ((sensitivity + specificity) / 2.0)
        if (sensitivity is not None and specificity is not None)
        else None
    )
    coverage = len(accepted) / total_eval if total_eval else None
    abstention_rate = len(abstained) / total_eval if total_eval else None
    selective_risk = (fp + fn) / len(accepted) if accepted else None

    auroc = None
    auprc = None
    scored = [r for r in labelled if isinstance(r.get('score'), (int, float))]
    if len(scored) >= 2 and len({r['referenceLabel'] for r in scored}) == 2:
        try:
            from sklearn.metrics import average_precision_score, roc_auc_score
            ys = [1 if r['referenceLabel'] == 'positive' else 0 for r in scored]
            ss = [float(r['score']) for r in scored]
            auroc = round(float(roc_auc_score(ys, ss)), 4)
            auprc = round(float(average_precision_score(ys, ss)), 4)
        except Exception:
            auroc = None
            auprc = None

    ci_lo, ci_hi = wilson_ci(tp + tn, len(accepted))

    return {
        'datasetVersion': dataset_version,
        'modelVersion': model_version,
        'evaluationConfig': evaluation_config or {'abstentionHandling': 'reported_separately_and_penalized_in_overall_accuracy'},
        'counts': {
            'totalEvaluatedCases': total_eval,
            'acceptedPredictions': len(accepted),
            'abstainedPredictions': len(abstained),
            'incorrectPredictions': fp + fn,
            'missingObservations': missing_obs,
        },
        'confusionMatrix': {'tn': tn, 'fp': fp, 'fn': fn, 'tp': tp},
        'metrics': {
            'accuracyOnAccepted': round(acc_accepted, 4) if acc_accepted is not None else None,
            'overallAccuracyTreatingAbstentionAsError': round(overall_acc_abstention_error, 4) if overall_acc_abstention_error is not None else None,
            'balancedAccuracy': round(balanced_acc, 4) if balanced_acc is not None else None,
            'precision': round(precision, 4) if precision is not None else None,
            'recall': round(recall, 4) if recall is not None else None,
            'f1Score': round(f1, 4) if f1 is not None else None,
            'sensitivity': round(sensitivity, 4) if sensitivity is not None else None,
            'specificity': round(specificity, 4) if specificity is not None else None,
            'falsePositiveRate': round(fpr, 4) if fpr is not None else None,
            'falseNegativeRate': round(fnr, 4) if fnr is not None else None,
            'auroc': auroc,
            'auprc': auprc,
            'abstentionRate': round(abstention_rate, 4) if abstention_rate is not None else None,
            'predictionCoverage': round(coverage, 4) if coverage is not None else None,
            'selectiveRisk': round(selective_risk, 4) if selective_risk is not None else None,
            'acceptedAccuracyCi95': [ci_lo, ci_hi],
        },
    }


def score_sus_questionnaire(responses: list[int]) -> float | None:
    """Standard 10-item System Usability Scale (0..100) from 1..5 Likert inputs."""
    if len(responses) != 10:
        return None
    total = 0
    for idx, val in enumerate(responses):
        clamped = min(5, max(1, int(val)))
        total += (clamped - 1) if idx % 2 == 0 else (5 - clamped)
    return round(total * 2.5, 2)


def compute_usability_summary(sessions_data: list[dict[str, Any]]) -> dict[str, Any]:
    sus_scores: list[float] = []
    tlx_loads: list[float] = []
    clarity_scores: list[float] = []
    uncertainty_scores: list[float] = []
    overload_scores: list[float] = []
    trust_scores: list[float] = []

    for s in sessions_data:
        fb = s.get('usabilityFeedback') or {}
        if not isinstance(fb, dict) or not fb:
            continue
        if isinstance(fb.get('susResponses'), list):
            sus = score_sus_questionnaire(fb['susResponses'])
            if sus is not None:
                sus_scores.append(sus)
        elif isinstance(fb.get('susScore'), (int, float)):
            sus_scores.append(float(fb['susScore']))

        if isinstance(fb.get('nasaTlx'), dict):
            vals = [float(v) for v in fb['nasaTlx'].values() if isinstance(v, (int, float))]
            if vals:
                tlx_loads.append(round(sum(vals) / len(vals), 2))

        for key, bucket in (
            ('clarityOfFindings', clarity_scores),
            ('understandingOfUncertainty', uncertainty_scores),
            ('informationOverload', overload_scores),
            ('perceivedTrust', trust_scores),
        ):
            if isinstance(fb.get(key), (int, float)):
                bucket.append(float(fb[key]))

    def _mean(arr: list[float]) -> float | None:
        return round(sum(arr) / len(arr), 2) if arr else None

    return {
        'responseCount': max(len(sus_scores), len(tlx_loads), len(clarity_scores), len(trust_scores)),
        'meanSusScore': _mean(sus_scores),
        'meanNasaTlxWorkload': _mean(tlx_loads),
        'meanClarityOfFindings': _mean(clarity_scores),
        'meanUncertaintyUnderstanding': _mean(uncertainty_scores),
        'meanPerceivedOverload': _mean(overload_scores),
        'meanPerceivedTrust': _mean(trust_scores),
        'notice': 'Perceived trust reflects subjective user ratings and is distinct from measured model reliability.',
    }


def compute_collaboration_metrics(
    sessions_data: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute paired Human-AI agreement, overrides, automation bias, error recovery, and timing."""
    by_condition: dict[str, list[dict[str, Any]]] = {}
    for row in sessions_data:
        by_condition.setdefault(row['condition'], []).append(row)

    condition_summaries: dict[str, Any] = {}
    for cond, rows in by_condition.items():
        clinical = compute_clinical_metrics(
            [
                {
                    'referenceLabel': r.get('referenceLabel'),
                    'predictedLabel': r.get('submittedFinding'),
                    'score': r.get('aiScore'),
                }
                for r in rows
            ]
        )
        durations = sorted(float(r['totalReviewMs']) for r in rows if isinstance(r.get('totalReviewMs'), (int, float)))
        first_dec = [float(r['firstDecisionMs']) for r in rows if isinstance(r.get('firstDecisionMs'), (int, float))]
        evid_ms = [float(r['evidenceInspectionMs']) for r in rows if isinstance(r.get('evidenceInspectionMs'), (int, float))]
        interactions = [float(r['interactionCount']) for r in rows if isinstance(r.get('interactionCount'), (int, float))]

        # Override & automation bias metrics where AI recommendation existed
        ai_compared = [
            r for r in rows
            if r.get('aiPredictedLabel') in {'positive', 'negative'}
            and r.get('submittedFinding') in {'positive', 'negative', 'indeterminate'}
        ]
        agreements = sum(1 for r in ai_compared if r['submittedFinding'] == r['aiPredictedLabel'])

        labelled_ai = [r for r in ai_compared if r.get('referenceLabel') in {'positive', 'negative'}]
        ai_wrong = [r for r in labelled_ai if r['aiPredictedLabel'] != r['referenceLabel']]
        ai_right = [r for r in labelled_ai if r['aiPredictedLabel'] == r['referenceLabel']]

        appropriate_overrides = sum(1 for r in ai_wrong if r['submittedFinding'] == r['referenceLabel'])
        inappropriate_overrides = sum(1 for r in ai_right if r['submittedFinding'] != r['referenceLabel'])
        automation_bias_events = sum(1 for r in ai_wrong if r['submittedFinding'] == r['aiPredictedLabel'])

        median_ms = round(statistics.median(durations), 2) if durations else None
        q1 = durations[len(durations) // 4] if len(durations) >= 4 else None
        q3 = durations[(3 * len(durations)) // 4] if len(durations) >= 4 else None

        condition_summaries[cond] = {
            'sessionCount': len(rows),
            'clinical': clinical,
            'collaboration': {
                'humanAiAgreementRate': round(agreements / len(ai_compared), 4) if ai_compared else None,
                'appropriateOverrideRate': round(appropriate_overrides / len(ai_wrong), 4) if ai_wrong else None,
                'inappropriateOverrideRate': round(inappropriate_overrides / len(ai_right), 4) if ai_right else None,
                'automationBiasRate': round(automation_bias_events / len(ai_wrong), 4) if ai_wrong else None,
                'errorRecoveryCount': appropriate_overrides,
                'aiWrongExposedCount': len(ai_wrong),
                'aiRightExposedCount': len(ai_right),
            },
            'efficiency': {
                'medianReviewMs': median_ms,
                'iqrReviewMs': round(q3 - q1, 2) if (q1 is not None and q3 is not None) else None,
                'meanFirstDecisionMs': round(sum(first_dec) / len(first_dec), 2) if first_dec else None,
                'meanEvidenceInspectionMs': round(sum(evid_ms) / len(evid_ms), 2) if evid_ms else None,
                'meanInteractions': round(sum(interactions) / len(interactions), 2) if interactions else None,
            },
            'usability': compute_usability_summary(rows),
        }

    # Paired comparisons across conditions matched by (participantId, studyCaseId)
    def _pair_outcomes(cond_a: str, cond_b: str) -> dict[str, Any]:
        map_a = {
            (r.get('participantId'), r.get('studyCaseId')): r
            for r in by_condition.get(cond_a, [])
            if r.get('referenceLabel') in {'positive', 'negative'}
        }
        map_b = {
            (r.get('participantId'), r.get('studyCaseId')): r
            for r in by_condition.get(cond_b, [])
            if r.get('referenceLabel') in {'positive', 'negative'}
        }
        shared = sorted(set(map_a.keys()) & set(map_b.keys()), key=str)
        a_correct = [map_a[k]['submittedFinding'] == map_a[k]['referenceLabel'] for k in shared]
        b_correct = [map_b[k]['submittedFinding'] == map_b[k]['referenceLabel'] for k in shared]
        time_diffs = [
            float(map_b[k]['totalReviewMs']) - float(map_a[k]['totalReviewMs'])
            for k in shared
            if isinstance(map_a[k].get('totalReviewMs'), (int, float))
            and isinstance(map_b[k].get('totalReviewMs'), (int, float))
        ]
        acc_a = (sum(a_correct) / len(a_correct)) if a_correct else None
        acc_b = (sum(b_correct) / len(b_correct)) if b_correct else None
        return {
            'pairedCount': len(shared),
            'accuracyDelta': round(acc_b - acc_a, 4) if (acc_a is not None and acc_b is not None) else None,
            'mcnemar': mcnemar_paired_test(a_correct, b_correct),
            'pairedTimeDiffMs': bootstrap_paired_mean_diff_ci(time_diffs),
        }

    return {
        'conditions': condition_summaries,
        'comparisons': {
            'staticAiVsHumanOnly': _pair_outcomes('human_only', 'static_ai'),
            'adaptiveAiVsHumanOnly': _pair_outcomes('human_only', 'adaptive_ai'),
            'adaptiveAiVsStaticAi': _pair_outcomes('static_ai', 'adaptive_ai'),
            'adaptiveAiVsAdaptiveNoRag': _pair_outcomes('adaptive_no_rag', 'adaptive_ai'),
        },
    }
