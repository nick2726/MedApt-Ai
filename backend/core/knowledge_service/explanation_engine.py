"""Provider-independent Structured LLM Explanation Engine (Phase 3)."""

from __future__ import annotations

import json
import os
import time
from typing import Any

from pydantic import BaseModel, Field

EXPLANATION_ENGINE_VERSION = 'exp-v3.0-grounded'


class CitationReference(BaseModel):
    evidenceId: str
    documentTitle: str
    publishingOrganization: str
    sourceUrl: str = ''
    sectionReference: str = 'Overview'
    sourceVersion: str = '1.0'
    retrievalScore: float = 0.0
    rerankScore: float = 0.0


class StructuredExplanation(BaseModel):
    explanationVersion: str = EXPLANATION_ENGINE_VERSION
    provider: str
    llmStatus: str  # 'available' | 'fallback_unavailable'
    assistanceMode: str
    modelFindings: str
    contextAwareExplanation: str
    supportingEvidenceIds: list[str] = Field(default_factory=list)
    citationReferences: list[CitationReference] = Field(default_factory=list)
    modelLimitations: list[str] = Field(default_factory=list)
    uncertaintyInformation: str
    outstandingReviewRequirements: list[str] = Field(default_factory=list)
    unsupportedOrUnansweredQuestions: list[str] = Field(default_factory=list)
    tokenUsage: dict[str, int] = Field(default_factory=lambda: {'promptTokens': 0, 'completionTokens': 0, 'totalTokens': 0})
    latencyMs: float = 0.0


def _build_citation_refs(citations: list[dict[str, Any]]) -> list[CitationReference]:
    return [
        CitationReference(
            evidenceId=str(c['evidenceId']),
            documentTitle=str(c.get('documentTitle', '')),
            publishingOrganization=str(c.get('publishingOrganization', '')),
            sourceUrl=str(c.get('sourceUrl', '')),
            sectionReference=str(c.get('sectionReference', 'Overview')),
            sourceVersion=str(c.get('sourceVersion', '1.0')),
            retrievalScore=float(c.get('retrievalScore', 0.0)),
            rerankScore=float(c.get('rerankScore', 0.0)),
        )
        for c in citations
    ]


class GroundedFallbackExplanationAdapter:
    """Deterministic grounded explanation synthesizer requiring zero external LLM API."""

    name = 'deterministic_grounded_fallback'

    @classmethod
    def generate(
        cls,
        *,
        policy_output: dict[str, Any],
        quality_result: dict[str, Any],
        model_output: dict[str, Any],
        uncertainty: dict[str, Any],
        abstention: dict[str, Any],
        evidence_bundle: dict[str, Any],
        question: str = '',
        unsupported_questions: list[str] | None = None,
    ) -> StructuredExplanation:
        start = time.perf_counter()
        mode = policy_output.get('assistanceMode', 'focused_review')
        raw_score = model_output.get('rawScore')
        abstained = bool(abstention.get('abstained'))
        policy_state = abstention.get('policyState', 'analysis_available')
        citations = list(evidence_bundle.get('citations') or [])
        citation_refs = _build_citation_refs(citations)
        ev_ids = [c.evidenceId for c in citation_refs]

        if abstained:
            findings_summary = (
                f'Automated binary prediction withheld (policy state: {policy_state}). '
                + (f'Uncalibrated raw model score recorded for audit only: {raw_score:.4f}.' if isinstance(raw_score, (int, float)) else 'No numeric model score generated.')
            )
        elif isinstance(raw_score, (int, float)):
            signal_label = 'Positive pneumonia screening signal' if raw_score >= 0.5 else 'No pneumonia screening signal detected'
            findings_summary = f'{signal_label} (uncalibrated raw sigmoid score: {raw_score:.4f}; model version: {model_output.get("modelVersion", "unspecified")}).'
        else:
            findings_summary = 'Model output is unavailable for this analysis.'

        unc_level = uncertainty.get('uncertaintyLevel', 'unavailable')
        entropy = uncertainty.get('predictiveEntropy')
        mc_std = uncertainty.get('epistemicStd')
        margin = uncertainty.get('decisionBoundaryMargin')
        unc_text = (
            f'Uncertainty level: {unc_level}; '
            f'predictive entropy={entropy if entropy is not None else "n/a"} bits; '
            f'MC Dropout std={mc_std if mc_std is not None else "n/a"}; '
            f'boundary margin={margin if margin is not None else "n/a"}; '
            f'calibration status={(model_output.get("calibration") or {}).get("status", "unavailable")}.'
        )

        # Build mode-adapted explanation strictly tied to verified inputs and retrieved citations
        ev_snippets = ' '.join(
            f'[{c["evidenceId"]}] ({c["documentTitle"]}, {c["sectionReference"]}): {c["relevantPassage"][:220].strip()}'
            for c in citations[:2]
        )
        if not ev_snippets:
            ev_snippets = 'No approved literature passages exceeded the relevance cutoff (insufficient_evidence state); explanation relies strictly on verified system telemetry.'

        if mode == 'focused_review':
            explanation = (
                f'Focused review for {policy_output.get("requestedContext", {}).get("clinicalTask", "review")}: '
                f'{findings_summary} Quality screening state: {quality_result.get("status", "not_evaluated")}. '
                f'{ev_snippets}'
            )
        elif mode == 'teaching':
            explanation = (
                f'Teaching breakdown: The chest radiograph classifier outputs an uncalibrated pixel-level sigmoid score ({raw_score if raw_score is not None else "n/a"}), '
                f'while uncertainty relies on MC Dropout across convolutional/dense dropout layers and binary entropy. '
                f'Quality check: {quality_result.get("status", "not_evaluated")}. '
                f'Educational literature context: {ev_snippets}'
            )
        elif mode == 'specialist_review':
            explanation = (
                f'Specialist technical provenance: Model {model_output.get("modelId", "bundled-pneumonia-cnn-v1")} '
                f'({model_output.get("modelVersion", "unspecified")}), preprocessing {model_output.get("preprocessingVersion", "n/a")}. '
                f'{findings_summary} {unc_text} Evidence trace: {ev_snippets}'
            )
        else:  # detailed_review
            explanation = (
                f'Detailed review: {findings_summary} '
                f'Scan quality status is "{quality_result.get("status", "not_evaluated")}". '
                f'Uncertainty assessment ({unc_text}) shows whether automated abstention applies. '
                f'Grounded evidence: {ev_snippets}'
            )

        if question.strip() and citations:
            explanation = f'Regarding "{question.strip()[:160]}": {explanation}'

        unanswered = list(unsupported_questions or [])
        if evidence_bundle.get('status') != 'available':
            unanswered.append('External medical guideline support for this specific query returned insufficient_evidence.')

        limitations = [
            *list(policy_output.get('invariants', {}).get('criticalWarnings') or []),
            'Attribution heatmaps reflect coarse 5x5 convolutional sensitivity only and are not lesion segmentations.',
        ]

        return StructuredExplanation(
            provider=cls.name,
            llmStatus='fallback_unavailable',
            assistanceMode=mode,
            modelFindings=findings_summary,
            contextAwareExplanation=explanation,
            supportingEvidenceIds=ev_ids,
            citationReferences=citation_refs,
            modelLimitations=limitations,
            uncertaintyInformation=unc_text,
            outstandingReviewRequirements=[
                'Clinician must inspect the original chest radiograph and correlate with clinical history/vitals.',
                'Research prototype decision support only; clinician retains final authority.',
            ],
            unsupportedOrUnansweredQuestions=unanswered,
            tokenUsage={'promptTokens': 0, 'completionTokens': 0, 'totalTokens': 0},
            latencyMs=round((time.perf_counter() - start) * 1000, 2),
        )


class GeminiExplanationAdapter:
    """Optional hosted Gemini adapter with strict PII-free prompting and fallback."""

    name = 'gemini'

    @classmethod
    def is_configured(cls) -> bool:
        provider = os.getenv('RAG_LLM_PROVIDER', '').strip().lower()
        api_key = os.getenv('GEMINI_API_KEY', '').strip()
        return bool(api_key and provider in {'gemini', 'google'})

    @classmethod
    def generate(
        cls,
        *,
        policy_output: dict[str, Any],
        quality_result: dict[str, Any],
        model_output: dict[str, Any],
        uncertainty: dict[str, Any],
        abstention: dict[str, Any],
        evidence_bundle: dict[str, Any],
        question: str = '',
        unsupported_questions: list[str] | None = None,
    ) -> StructuredExplanation | None:
        if not cls.is_configured():
            return None

        start = time.perf_counter()
        try:
            import google.generativeai as genai

            genai.configure(api_key=os.getenv('GEMINI_API_KEY', '').strip())
            model_name = os.getenv('RAG_LLM_MODEL', 'gemini-1.5-flash').strip() or 'gemini-1.5-flash'
            timeout_s = max(3, int(os.getenv('RAG_REQUEST_TIMEOUT_SECONDS', '20')))
            max_tokens = min(1200, max(128, int(os.getenv('RAG_MAX_GENERATED_TOKENS', '700'))))

            citations = list(evidence_bundle.get('citations') or [])
            evidence_json = json.dumps([
                {
                    'evidenceId': str(c['evidenceId']),
                    'title': c.get('documentTitle'),
                    'section': c.get('sectionReference'),
                    'passage': str(c.get('relevantPassage', ''))[:450],
                }
                for c in citations
            ])

            prompt = (
                'You are a strictly grounded healthcare research explanation component. Return VALID JSON ONLY matching the keys: '
                'modelFindings, contextAwareExplanation, supportingEvidenceIds, modelLimitations, uncertaintyInformation, '
                'outstandingReviewRequirements, unsupportedOrUnansweredQuestions.\n'
                'PROHIBITIONS: Never generate a new diagnosis, never override abstention or uncertainty, never invent citations '
                'not in supportingEvidenceIds, and never prescribe treatments or dosages.\n'
                f'Assistance Mode: {policy_output.get("assistanceMode")}\n'
                f'De-identified Findings JSON: {json.dumps({"rawScore": model_output.get("rawScore"), "abstained": abstention.get("abstained"), "policyState": abstention.get("policyState"), "quality": quality_result.get("status"), "uncertainty": uncertainty})}\n'
                f'Allowed Evidence Passages: {evidence_json}\n'
                f'Clinician Question (de-identified): {question.strip()[:400]}\n'
            )

            model = genai.GenerativeModel(model_name)
            resp = model.generate_content(
                prompt,
                generation_config={'max_output_tokens': max_tokens, 'temperature': 0.1},
                request_options={'timeout': timeout_s},
            )
            raw_text = (getattr(resp, 'text', '') or '').strip()
            if raw_text.startswith('```'):
                raw_text = raw_text.strip('`').removeprefix('json').strip()
            parsed = json.loads(raw_text)

            valid_ids = {str(c['evidenceId']) for c in citations}
            returned_ids = [str(eid) for eid in (parsed.get('supportingEvidenceIds') or []) if str(eid) in valid_ids]
            usage_meta = getattr(resp, 'usage_metadata', None)
            prompt_tok = int(getattr(usage_meta, 'prompt_token_count', 0) or 0)
            cand_tok = int(getattr(usage_meta, 'candidates_token_count', 0) or 0)

            return StructuredExplanation(
                provider=cls.name,
                llmStatus='available',
                assistanceMode=policy_output.get('assistanceMode', 'focused_review'),
                modelFindings=str(parsed['modelFindings']),
                contextAwareExplanation=str(parsed['contextAwareExplanation']),
                supportingEvidenceIds=returned_ids,
                citationReferences=_build_citation_refs([c for c in citations if str(c['evidenceId']) in returned_ids]),
                modelLimitations=[str(x) for x in (parsed.get('modelLimitations') or [])],
                uncertaintyInformation=str(parsed['uncertaintyInformation']),
                outstandingReviewRequirements=[str(x) for x in (parsed.get('outstandingReviewRequirements') or ['Clinician review required.'])],
                unsupportedOrUnansweredQuestions=list(set([*(unsupported_questions or []), *(str(x) for x in (parsed.get('unsupportedOrUnansweredQuestions') or []))])),
                tokenUsage={'promptTokens': prompt_tok, 'completionTokens': cand_tok, 'totalTokens': prompt_tok + cand_tok},
                latencyMs=round((time.perf_counter() - start) * 1000, 2),
            )
        except Exception:
            return None


def generate_structured_explanation(**kwargs) -> StructuredExplanation:
    """Attempt configured hosted LLM adapter first, then fail-safe deterministic grounded fallback."""
    hosted = GeminiExplanationAdapter.generate(**kwargs)
    if hosted is not None:
        return hosted
    return GroundedFallbackExplanationAdapter.generate(**kwargs)
