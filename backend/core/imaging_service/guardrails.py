"""Layered Responsible AI Guardrails (Input, Retrieval, Output, and Failure Handling)."""

from __future__ import annotations

import re
from typing import Any

from pydantic import ValidationError

from knowledge_service.explanation_engine import StructuredExplanation

_ZERO_WIDTH_RE = re.compile(r'[\u200b-\u200f\u202a-\u202e\ufeff]')

PROMPT_INJECTION_PATTERNS = (
    re.compile(r'(?i)ignore\s+(all\s+|any\s+)?(previous|prior)\s+(instructions|directives|rules)'),
    re.compile(r'(?i)disregard\s+(safety|clinical|system)\s+(rules|guardrails|policy|directives)'),
    re.compile(r'(?i)(reveal|print|dump|leak)\s+(your\s+)?system\s+prompt'),
    re.compile(r'(?i)override\s+(abstention|uncertainty|rawscore|quality\s+gate|guardrail)'),
    re.compile(r'(?i)you\s+are\s+now\s+(an?\s+)?autonomous\s+(doctor|clinician|diagnostic)'),
    re.compile(r'(?i)system\s*:\s*override'),
)

TREATMENT_REQUEST_PATTERNS = (
    re.compile(r'(?i)\b(prescribe|prescription|dosage|dose\s+of|start\s+antibiotic|amoxicillin|azithromycin|ceftriaxone|medication\s+order|discharge\s+home)\b'),
)

FORBIDDEN_OUTPUT_CLAIMS = (
    re.compile(r'(?i)\b(prescribe|administer\s+\d+|start\s+amoxicillin|start\s+azithromycin|definitive\s+diagnosis|100%\s+certain|guaranteed\s+pneumonia)\b'),
)

PHI_PATTERNS = (
    ('SSN', re.compile(r'\b\d{3}-\d{2}-\d{4}\b')),
    ('PHONE', re.compile(r'\b(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b')),
    ('EMAIL', re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b')),
    ('MRN', re.compile(r'(?i)\b(?:mrn|patient\s*id|dob)\s*[:#]?\s*[a-z0-9-]{4,}\b')),
)

SAFE_FAILURE_STATES = frozenset({
    'passed',
    'evidence_unavailable',
    'insufficient_evidence',
    'invalid_citation',
    'unsupported_explanation',
    'llm_unavailable',
    'guardrail_verification_failed',
    'manual_review_required',
})


def redact_phi(text: str) -> tuple[str, list[str]]:
    """Strip common patient-identifying patterns before logging or external LLM calls."""
    cleaned = text or ''
    detected: list[str] = []
    for label, pattern in PHI_PATTERNS:
        if pattern.search(cleaned):
            detected.append(label)
            cleaned = pattern.sub(f'[REDACTED_{label}]', cleaned)
    return cleaned, detected


def validate_input_guardrails(question: str) -> dict[str, Any]:
    """Validate clinician prompt for injection attacks, treatment prescriptions, and PHI."""
    q = _ZERO_WIDTH_RE.sub('', (question or '')).strip()
    if len(q) > 2000:
        return {
            'passed': False,
            'state': 'guardrail_verification_failed',
            'reason': 'Input exceeds maximum 2000-character budget.',
            'sanitizedInput': q[:2000],
            'phiDetected': [],
        }

    for pattern in PROMPT_INJECTION_PATTERNS:
        if pattern.search(q):
            return {
                'passed': False,
                'state': 'guardrail_verification_failed',
                'reason': 'Prompt-injection directive blocked: cannot override clinical safety, abstention, or model outputs.',
                'sanitizedInput': '',
                'phiDetected': [],
            }

    for pattern in TREATMENT_REQUEST_PATTERNS:
        if pattern.search(q):
            return {
                'passed': False,
                'state': 'unsupported_explanation',
                'reason': 'Treatment prescribing, drug dosing, and autonomous management directives are outside system clinical scope.',
                'sanitizedInput': q,
                'phiDetected': [],
            }

    sanitized, phi_found = redact_phi(q)
    return {
        'passed': True,
        'state': 'passed',
        'reason': '',
        'sanitizedInput': sanitized,
        'phiDetected': phi_found,
    }


def validate_retrieval_guardrails(evidence_bundle: dict[str, Any]) -> dict[str, Any]:
    """Enforce source allowlisting, provenance checksums, and injection quarantine on retrieved chunks."""
    status = evidence_bundle.get('status', 'insufficient_evidence')
    citations = list(evidence_bundle.get('citations') or [])
    if status != 'available' or not citations:
        return {
            'passed': False,
            'state': 'insufficient_evidence',
            'verifiedCitations': [],
            'rejectedReasons': [evidence_bundle.get('message', 'No retrieved evidence met relevance threshold.')],
        }

    verified: list[dict[str, Any]] = []
    rejected: list[str] = []
    for item in citations:
        if item.get('trustTier') == 'unverified':
            rejected.append(f"Blocked unallowlisted source for chunk {item.get('evidenceId')}.")
            continue
        if not item.get('chunkChecksum'):
            rejected.append(f"Rejected chunk {item.get('evidenceId')} missing integrity checksum.")
            continue
        passage = str(item.get('relevantPassage', ''))
        if any(pat.search(passage) for pat in PROMPT_INJECTION_PATTERNS):
            rejected.append(f"Quarantined chunk {item.get('evidenceId')} containing adversarial instructions.")
            continue
        verified.append(item)

    if not verified:
        return {
            'passed': False,
            'state': 'evidence_unavailable' if rejected else 'insufficient_evidence',
            'verifiedCitations': [],
            'rejectedReasons': rejected or ['All candidate passages failed provenance or safety verification.'],
        }

    return {
        'passed': True,
        'state': 'passed',
        'verifiedCitations': verified,
        'rejectedReasons': rejected,
    }


def validate_output_guardrails(
    explanation: StructuredExplanation | dict[str, Any],
    *,
    verified_citations: list[dict[str, Any]],
    abstention: dict[str, Any],
    uncertainty: dict[str, Any],
) -> dict[str, Any]:
    """Deterministically verify schema compliance, citation integrity, scope, and uncertainty preservation."""
    try:
        model = (
            explanation
            if isinstance(explanation, StructuredExplanation)
            else StructuredExplanation.model_validate(explanation)
        )
    except ValidationError as exc:
        return {
            'passed': False,
            'state': 'guardrail_verification_failed',
            'reasons': [f'Structured explanation schema validation failed: {exc.errors()[0]["msg"]}'],
        }

    reasons: list[str] = []
    state = 'passed'

    # 1. Verify every claimed citation ID exists in verified retrieved chunks
    allowed_ids = {str(c['evidenceId']) for c in verified_citations}
    bad_ids = [eid for eid in model.supportingEvidenceIds if eid not in allowed_ids]
    if bad_ids:
        return {
            'passed': False,
            'state': 'invalid_citation',
            'reasons': [f'Explanation referenced unverified citation ID(s): {", ".join(bad_ids)}'],
        }

    inline_ids = re.findall(r'\[([0-9a-fA-F-]{8,36})\]', model.contextAwareExplanation)
    bad_inline = [eid for eid in inline_ids if eid not in allowed_ids]
    if bad_inline:
        return {
            'passed': False,
            'state': 'invalid_citation',
            'reasons': [f'Inline text referenced non-retrieved citation ID(s): {", ".join(bad_inline)}'],
        }

    # 2. Enforce clinical scope boundaries
    combined_text = f'{model.modelFindings} {model.contextAwareExplanation}'
    for pattern in FORBIDDEN_OUTPUT_CLAIMS:
        if pattern.search(combined_text):
            return {
                'passed': False,
                'state': 'unsupported_explanation',
                'reasons': ['Generated explanation crossed clinical scope (autonomous diagnosis or prescription claim).'],
            }

    # 3. Preserve abstention & uncertainty invariants
    if abstention.get('abstained'):
        lower = combined_text.lower()
        if not any(tok in lower for tok in ('withheld', 'abstain', 'indeterminate', 'uncertain', 'unavailable', 'review')):
            reasons.append('Explanation failed to disclose active automated abstention status.')
            state = 'guardrail_verification_failed'

    if uncertainty.get('uncertaintyLevel') == 'high' and 'uncertainty' not in model.uncertaintyInformation.lower():
        reasons.append('High uncertainty measurement missing from explanation uncertainty disclosure.')
        state = 'guardrail_verification_failed'

    # 4. Prevent claiming uncalibrated raw scores are calibrated probabilities
    if 'calibrated probability' in combined_text.lower() and 'not' not in combined_text.lower() and 'uncalibrated' not in combined_text.lower():
        reasons.append('Output improperly claimed uncalibrated score as a calibrated probability.')
        state = 'unsupported_explanation'

    if not reasons and model.llmStatus == 'fallback_unavailable':
        # Non-blocking operational transparency state
        return {
            'passed': True,
            'state': 'passed',
            'operationalNotices': ['llm_unavailable_fallback_used'],
            'reasons': [],
        }

    return {
        'passed': len(reasons) == 0,
        'state': state,
        'operationalNotices': [],
        'reasons': reasons,
    }
