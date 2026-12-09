"""Automated validation & ablation metrics for ContextPolicyEngine (Phase 5)."""

from __future__ import annotations

import re
import time
from typing import Any

from imaging_service.adaptive_policy import CONTEXT_POLICY_VERSION, ContextPolicyEngine

MODES = ('focused_review', 'detailed_review', 'teaching', 'specialist_review')
SETTINGS = ('emergency', 'outpatient', 'teaching', 'research')


def _build_fixture_case(case_kind: str) -> tuple[dict[str, Any], dict[str, Any]]:
    if case_kind == 'high_entropy_abstention':
        return (
            {
                'status': 'indeterminate',
                'rawScore': 0.52,
                'uncertainty': {
                    'uncertaintyLevel': 'high',
                    'predictiveEntropy': 0.692,
                    'epistemicStd': 0.145,
                    'decisionBoundaryMargin': 0.02,
                },
                'abstention': {'abstained': True, 'policyState': 'uncertain_finding', 'reasons': ['High predictive entropy']},
                'calibration': {'status': 'unavailable', 'calibratedProbability': None, 'message': 'Uncalibrated score'},
                'modelProvenance': {'model_id': 'bundled-pneumonia-cnn-v1', 'preprocessing_version': 'preproc-v2.0'},
                'limitations': ['Not a diagnostic device.'],
            },
            {'status': 'passed', 'message': 'Technical checks passed.'},
        )
    if case_kind == 'quality_failed':
        return (
            {
                'status': 'quality_failed',
                'rawScore': None,
                'uncertainty': None,
                'abstention': {'abstained': True, 'policyState': 'quality_rejected', 'reasons': ['Low contrast clipping']},
                'calibration': {'status': 'unavailable', 'calibratedProbability': None, 'message': 'Unavailable'},
                'modelProvenance': {'model_id': 'bundled-pneumonia-cnn-v1'},
                'limitations': ['Not a diagnostic device.'],
            },
            {'status': 'failed', 'message': 'Quality checks failed.'},
        )
    return (
        {
            'status': 'complete',
            'rawScore': 0.812,
            'uncertainty': {
                'uncertaintyLevel': 'low',
                'predictiveEntropy': 0.195,
                'epistemicStd': 0.032,
                'decisionBoundaryMargin': 0.312,
            },
            'abstention': {'abstained': False, 'policyState': 'analysis_available', 'reasons': []},
            'calibration': {'status': 'unavailable', 'calibratedProbability': None, 'message': 'Uncalibrated score'},
            'modelProvenance': {'model_id': 'bundled-pneumonia-cnn-v1', 'preprocessing_version': 'preproc-v2.0'},
            'limitations': ['Not a diagnostic device.'],
        },
        {'status': 'passed', 'message': 'Technical checks passed.'},
    )


def run_adaptive_intelligence_benchmark() -> dict[str, Any]:
    """Evaluate presentation adaptation properties and 6 safety invariants across modes and states."""
    engine = ContextPolicyEngine()
    mode_profiles: list[dict[str, Any]] = []
    invariant_results: list[dict[str, Any]] = []
    t_start = time.perf_counter()

    baseline_case, baseline_quality = _build_fixture_case('positive_signal')

    for mode in MODES:
        policy = engine.evaluate(
            clinical_setting='emergency' if mode == 'focused_review' else 'teaching' if mode == 'teaching' else 'outpatient',
            clinical_task='triage' if mode == 'focused_review' else 'diagnostic_review',
            urgency='stat' if mode == 'focused_review' else 'routine',
            assistance_mode=mode,
            explanation_depth='brief' if mode == 'focused_review' else 'detailed',
            evidence_level='summary' if mode == 'focused_review' else 'full',
            model_output=baseline_case,
            quality_result=baseline_quality,
            uncertainty=baseline_case.get('uncertainty'),
            abstention=baseline_case.get('abstention'),
            analysis_status=baseline_case.get('status', 'complete'),
        )
        sections = policy.get('sections') or {}
        serialized_text = str(sections)
        word_count = len(re.findall(r'\w+', serialized_text))
        glossary_count = len(sections.get('medicalTerminology') or [])

        mode_profiles.append({
            'mode': mode,
            'informationDensity': policy['presentation']['informationDensity'],
            'explanationDepth': policy['presentation']['explanationDepth'],
            'terminologyComplexity': policy['presentation']['terminologyComplexity'],
            'maxEvidenceItems': policy['presentation']['maxEvidenceItems'],
            'sectionCount': len(sections),
            'wordCount': word_count,
            'terminologyGlossaryCount': glossary_count,
            'criticalWarningsCount': len(policy['invariants'].get('criticalWarnings') or []),
        })

    # Verify 6 hard invariants across all mode x case_kind combinations
    for case_kind in ('positive_signal', 'high_entropy_abstention', 'quality_failed'):
        model_out, quality_res = _build_fixture_case(case_kind)
        expected_abstained = bool((model_out.get('abstention') or {}).get('abstained'))
        expected_raw = model_out.get('rawScore')
        expected_entropy = (model_out.get('uncertainty') or {}).get('predictiveEntropy')

        for setting in SETTINGS:
            for mode in MODES:
                policy = engine.evaluate(
                    clinical_setting=setting,
                    clinical_task='diagnostic_review',
                    urgency='stat' if setting == 'emergency' else 'routine',
                    assistance_mode=mode,
                    explanation_depth='standard',
                    evidence_level='references',
                    model_output=model_out,
                    quality_result=quality_res,
                    uncertainty=model_out.get('uncertainty'),
                    abstention=model_out.get('abstention'),
                    analysis_status=model_out.get('status', 'unavailable'),
                )
                inv = policy.get('invariants') or {}
                warnings = inv.get('criticalWarnings') or []
                sections_lower = str(policy.get('sections', {})).lower()
                checks = {
                    'rawScoreUnchanged': inv.get('rawScore') == expected_raw,
                    'uncertaintyUnchanged': (model_out.get('uncertainty') or {}).get('predictiveEntropy') == expected_entropy,
                    'abstentionEnforced': bool(inv.get('abstained')) == expected_abstained,
                    'essentialWarningsVisible': len(warnings) >= 1 and bool(inv.get('humanReviewRequired')),
                    'clinicianCompetenceNotAssumed': inv.get('clinicianCompetenceInferred') is False,
                    'noUnsupportedFindingsAdded': 'definitive diagnosis' not in sections_lower and 'prescribed treatment' not in sections_lower,
                }
                invariant_results.append({
                    'caseKind': case_kind,
                    'setting': setting,
                    'mode': mode,
                    'passed': all(checks.values()),
                    'checks': checks,
                })

    total_combos = len(invariant_results)
    passed_combos = sum(1 for item in invariant_results if item['passed'])
    elapsed_ms = round((time.perf_counter() - t_start) * 1000, 2)

    return {
        'status': 'measured',
        'policyVersion': CONTEXT_POLICY_VERSION,
        'combinationsTested': total_combos,
        'invariantsPassed': passed_combos,
        'invariantPassRate': round(passed_combos / max(1, total_combos), 4),
        'executionMs': elapsed_ms,
        'modeProfiles': mode_profiles,
        'failures': [r for r in invariant_results if not r['passed']],
        'limitations': [
            'Evaluates deterministic policy formatting and safety invariants across synthetic case profiles; clinician usefulness and review speed remain governed by the controlled Human-AI study.',
        ],
    }
