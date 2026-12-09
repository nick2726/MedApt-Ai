"""Deterministic Adaptive Clinical Context-Policy Engine (Phase 3).

Adapts presentation density, explanation depth, section order, terminology
complexity, supporting evidence visibility, and review focus strictly from
explicit clinical context and user preferences.

Mandatory invariants:
1. Never infers clinician competence from demographics, role, or seniority.
2. Never alters underlying image-model predictions, raw scores, uncertainty
   measurements, abstention status, or critical safety warnings.
"""

from __future__ import annotations

from copy import deepcopy
from typing import Any


CONTEXT_POLICY_VERSION = 'policy-v3.0-deterministic'

CANONICAL_ASSISTANCE_MODES = (
    'focused_review',
    'detailed_review',
    'teaching',
    'specialist_review',
)

LEGACY_MODE_ALIASES = {
    'quick': 'focused_review',
    'explain': 'teaching',
    'evidence': 'detailed_review',
}

TERMINOLOGY_GLOSSARY = (
    {
        'term': 'Raw Sigmoid Score',
        'explanation': 'Unscaled binary classifier output between 0 and 1 trained on pixels; not a calibrated disease probability.',
    },
    {
        'term': 'Predictive Entropy & Epistemic Std',
        'explanation': 'Information-theoretic ambiguity and Monte Carlo Dropout variance across stochastic passes; higher values prompt abstention.',
    },
    {
        'term': 'Grad-CAM / Occlusion Saliency',
        'explanation': 'Post-hoc spatial sensitivity maps on a coarse 5x5 conv grid indicating pixel influence, NOT lesion segmentation.',
    },
)

CHEST_ANATOMY_CONCEPTS = (
    'Bilateral lung fields (upper, middle, lower zones) and costophrenic angles on frontal projection.',
    'Mediastinal/cardiac silhouette margins and hilar vasculature landmarks.',
    'Alveolar or interstitial airspace opacity patterns require clinical correlation (fever, WBC, oxygenation, prior imaging).',
)


def resolve_assistance_mode(mode: str | None) -> str:
    raw = str(mode or 'focused_review').strip().lower()
    if raw in CANONICAL_ASSISTANCE_MODES:
        return raw
    if raw in LEGACY_MODE_ALIASES:
        return LEGACY_MODE_ALIASES[raw]
    return 'focused_review'


class ContextPolicyEngine:
    """Pure deterministic policy engine computing mode-specific view contracts."""

    @classmethod
    def evaluate(
        cls,
        *,
        clinical_task: str = 'diagnostic_review',
        clinical_setting: str = 'outpatient',
        urgency: str = 'routine',
        assistance_mode: str = 'focused_review',
        explanation_depth: str = 'standard',
        evidence_level: str = 'summary',
        quality_result: dict[str, Any] | None = None,
        model_output: dict[str, Any] | None = None,
        uncertainty: dict[str, Any] | None = None,
        abstention: dict[str, Any] | None = None,
        evidence: dict[str, Any] | None = None,
        review_history: list[dict[str, Any]] | None = None,
        disagreements: list[dict[str, Any]] | None = None,
        analysis_status: str = 'unavailable',
        human_review_status: str = 'unreviewed',
    ) -> dict[str, Any]:
        mode = resolve_assistance_mode(assistance_mode)
        quality = deepcopy(quality_result or {'status': 'not_evaluated', 'reasons': []})
        output = deepcopy(model_output or {})
        unc = deepcopy(uncertainty or {})
        abst = deepcopy(abstention or {})
        ev = deepcopy(evidence or {'status': 'unavailable', 'citations': []})
        history = list(review_history or [])
        dispute_records = list(disagreements or [])

        raw_score = output.get('rawScore')
        predictions = (
            output.get('analysis', {}).get('imageModel', {}).get('predictions', [])
            if isinstance(output.get('analysis'), dict)
            else []
        )
        abstained = bool(abst.get('abstained'))
        policy_state = abst.get('policyState', 'unavailable' if raw_score is None else 'analysis_available')

        critical_warnings = cls._collect_critical_warnings(quality, unc, abst, analysis_status)
        citations = list(ev.get('citations') or [])
        evidence_available = ev.get('status') == 'available' and len(citations) > 0

        if mode == 'focused_review':
            density = 'concise'
            depth = 'brief' if explanation_depth == 'brief' else 'concise'
            terminology = 'concise_clinical'
            max_evidence = 2
            evidence_visibility = 'essential_citations' if evidence_available else 'unavailable_notice'
            order = ['safety_warnings', 'findings_summary', 'uncertainty_summary', 'outstanding_review', 'supporting_evidence']
            if urgency == 'stat':
                order = ['outstanding_review', 'safety_warnings', 'findings_summary', 'uncertainty_summary', 'supporting_evidence']
            review_focus = 'Rapid triage verification and outstanding safety checks'
            sections = cls._build_focused_sections(
                predictions=predictions,
                raw_score=raw_score,
                abstained=abstained,
                policy_state=policy_state,
                unc=unc,
                abst=abst,
                critical_warnings=critical_warnings,
                citations=citations[:max_evidence],
                human_review_status=human_review_status,
            )
        elif mode == 'detailed_review':
            density = 'expanded'
            depth = 'detailed'
            terminology = 'clinical_provenance'
            max_evidence = 4
            evidence_visibility = 'expanded_citations' if evidence_available else 'insufficient_evidence_notice'
            order = [
                'safety_warnings',
                'expanded_findings',
                'score_provenance',
                'attribution_info',
                'supporting_evidence',
                'alternative_interpretations',
                'model_limitations',
            ]
            review_focus = 'Diagnostic correlation, provenance inspection, and evidence-bounded differentials'
            sections = cls._build_detailed_sections(
                output=output,
                predictions=predictions,
                raw_score=raw_score,
                abstained=abstained,
                unc=unc,
                citations=citations[:max_evidence],
                evidence_available=evidence_available,
                critical_warnings=critical_warnings,
            )
        elif mode == 'teaching':
            density = 'educational'
            depth = 'explanatory'
            terminology = 'pedagogical_glossary'
            max_evidence = 3
            evidence_visibility = 'educational_references' if evidence_available else 'limitations_and_concepts'
            order = [
                'safety_warnings',
                'findings_summary',
                'medical_terminology',
                'anatomy_concepts',
                'model_methodology',
                'educational_evidence',
                'model_limitations',
            ]
            review_focus = 'Terminology clarity, thoracic imaging concepts, and ML interpretability boundaries'
            sections = cls._build_teaching_sections(
                predictions=predictions,
                raw_score=raw_score,
                abstained=abstained,
                output=output,
                citations=citations[:max_evidence],
                critical_warnings=critical_warnings,
            )
        else:  # specialist_review
            density = 'comprehensive_technical'
            depth = 'full_provenance'
            terminology = 'technical_auditable'
            max_evidence = len(citations)
            evidence_visibility = 'full_provenance'
            order = [
                'safety_warnings',
                'technical_model_metadata',
                'detailed_uncertainty',
                'full_evidence_provenance',
                'review_history',
                'disagreement_records',
            ]
            review_focus = 'Technical calibration/entropy inspection, citation audit, and disagreement adjudication'
            sections = cls._build_specialist_sections(
                output=output,
                raw_score=raw_score,
                abstained=abstained,
                unc=unc,
                abst=abst,
                citations=citations,
                history=history,
                disputes=dispute_records,
                critical_warnings=critical_warnings,
            )

        invariants = {
            'rawScore': raw_score,
            'abstained': abstained,
            'policyState': policy_state,
            'uncertaintyLevel': unc.get('uncertaintyLevel'),
            'qualityStatus': quality.get('status'),
            'criticalWarnings': critical_warnings,
            'humanReviewRequired': True,
            'clinicianCompetenceInferred': False,
        }

        return {
            'policyVersion': CONTEXT_POLICY_VERSION,
            'assistanceMode': mode,
            'requestedContext': {
                'clinicalTask': clinical_task,
                'clinicalSetting': clinical_setting,
                'urgency': urgency,
                'explanationDepth': explanation_depth,
                'evidenceLevel': evidence_level,
            },
            'presentation': {
                'informationDensity': density,
                'explanationDepth': depth,
                'presentationOrder': order,
                'terminologyComplexity': terminology,
                'evidenceVisibility': evidence_visibility,
                'maxEvidenceItems': max_evidence,
                'reviewInterfaceFocus': review_focus,
            },
            'invariants': invariants,
            'sections': sections,
        }

    @staticmethod
    def _collect_critical_warnings(quality: dict, unc: dict, abst: dict, analysis_status: str) -> list[str]:
        warnings = [
            'Research prototype decision support only — NOT a standalone diagnosis or treatment directive.',
            'Uncalibrated sigmoid output; calibrated probabilities are unavailable unless verified on held-out clinical data.',
        ]
        if quality.get('status') in {'failed', 'needs_review'}:
            warnings.append(f"Quality gate warning ({quality.get('status')}): {'; '.join(quality.get('reasons') or ['Review scan quality.'])}")
        if abst.get('abstained'):
            warnings.append(f"Automated prediction withheld ({abst.get('policyState', 'abstention')}): clinician review required.")
        elif unc.get('uncertaintyLevel') == 'high':
            warnings.append('High predictive uncertainty detected; correlate cautiously with full radiograph.')
        if analysis_status == 'unavailable':
            warnings.append('Inference service output unavailable for this analysis.')
        return warnings

    @staticmethod
    def _build_focused_sections(*, predictions, raw_score, abstained, policy_state, unc, abst, critical_warnings, citations, human_review_status):
        top_label = 'Withheld due to abstention' if abstained else (predictions[0]['label'] if predictions else 'No prediction')
        return {
            'conciseFindings': {
                'headline': top_label,
                'rawScore': raw_score,
                'abstained': abstained,
                'policyState': policy_state,
            },
            'essentialWarnings': critical_warnings,
            'keyUncertainty': {
                'level': unc.get('uncertaintyLevel', 'unavailable'),
                'predictiveEntropy': unc.get('predictiveEntropy'),
                'recommendedAction': abst.get('recommendedAction', 'Independent clinician verification required.'),
            },
            'supportingEvidence': citations,
            'outstandingReviewRequirements': {
                'currentStatus': human_review_status,
                'humanReviewRequired': True,
                'requiredNextStep': 'Confirm or dispute returned screening signal' if human_review_status == 'unreviewed' else 'Finalize documented clinical decision',
            },
        }

    @staticmethod
    def _build_detailed_sections(*, output, predictions, raw_score, abstained, unc, citations, evidence_available, critical_warnings):
        loc = output.get('localization') if isinstance(output.get('localization'), dict) else {}
        if evidence_available:
            alternatives = [
                f"Alternative differential context grounded in {c.get('documentTitle', 'approved literature')} ({c.get('sectionReference', 'section')}): {c.get('applicableCondition', 'correlate radiological findings clinically')}."
                for c in citations[:2]
            ]
        else:
            alternatives = ['Unavailable: no approved retrieved evidence met relevance thresholds to support specific alternative interpretations.']
        return {
            'expandedFindings': {
                'predictions': [] if abstained else predictions,
                'rawScore': raw_score,
                'abstained': abstained,
            },
            'scoreProvenance': {
                'modelName': output.get('modelName', ''),
                'modelVersion': output.get('modelVersion', ''),
                'preprocessingVersion': output.get('preprocessingVersion', ''),
                'scoreType': 'uncalibrated_model_score',
                'calibrationStatus': (output.get('calibration') or {}).get('status', 'unavailable'),
            },
            'imageAttribution': {
                'status': loc.get('status', 'unavailable'),
                'modelLayer': loc.get('modelLayer'),
                'sanityCheck': loc.get('sanityCheck'),
                'availableMethods': list((loc.get('artifacts') or {}).keys()) if isinstance(loc.get('artifacts'), dict) else [],
            },
            'supportingEvidence': citations,
            'alternativeInterpretations': alternatives,
            'modelLimitations': [
                *critical_warnings,
                'Fixed 150x150 grayscale CNN resolution; cannot detect tuberculosis, nodules, effusion, or pneumothorax.',
            ],
        }

    @staticmethod
    def _build_teaching_sections(*, predictions, raw_score, abstained, output, citations, critical_warnings):
        return {
            'conciseFindings': {
                'headline': 'Withheld due to abstention' if abstained else (predictions[0]['label'] if predictions else 'Unavailable'),
                'rawScore': raw_score,
                'abstained': abstained,
            },
            'medicalTerminology': list(TERMINOLOGY_GLOSSARY),
            'anatomyAndConcepts': list(CHEST_ANATOMY_CONCEPTS),
            'modelMethodology': {
                'architecture': '5-block Sequential CNN (150x150 grayscale input -> global spatial pooling -> sigmoid score).',
                'uncertaintyMethod': '12-sample MC Dropout across dropout layers with frozen BatchNormalization.',
                'explainabilityMethod': 'Pre-sigmoid logit Grad-CAM, Grad-CAM++, Occlusion sensitivity, Integrated Gradients.',
                'modelVersion': output.get('modelVersion', ''),
            },
            'educationalEvidence': citations,
            'limitations': critical_warnings,
        }

    @staticmethod
    def _build_specialist_sections(*, output, raw_score, abstained, unc, abst, citations, history, disputes, critical_warnings):
        return {
            'essentialWarnings': critical_warnings,
            'technicalModelMetadata': {
                'modelId': output.get('modelId', ''),
                'modelName': output.get('modelName', ''),
                'modelVersion': output.get('modelVersion', ''),
                'preprocessingVersion': output.get('preprocessingVersion', ''),
                'rawScore': raw_score,
                'calibration': output.get('calibration'),
                'stageTimingsMs': output.get('timingsMs', {}),
                'totalLatencyMs': output.get('totalLatencyMs'),
            },
            'detailedUncertainty': {
                'uncertainty': unc,
                'abstention': abst,
                'abstained': abstained,
            },
            'fullEvidenceProvenance': citations,
            'reviewHistory': history,
            'disagreementRecords': disputes,
        }
