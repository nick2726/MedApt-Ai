# Layered Responsible AI Guardrails — MedAdapt AI

Backend module: `backend/core/imaging_service/guardrails.py`

## Three-Layer Deterministic Defense

```mermaid
flowchart TD
    REQ["User / Clinician Query"] --> IG["Layer 1: Input Guardrails (Length, Prompt Injection, Treatment Rx Block, PHI Redaction)"]
    IG -->|Blocked| F1["guardrail_verification_failed / unsupported_explanation"]
    IG -->|Passed| RET["Hybrid RAG Retrieval"]
    RET --> RG["Layer 2: Retrieval Guardrails (Allowlist Check, SHA-256 Checksum, Directive Quarantine)"]
    RG -->|Failed| F2["insufficient_evidence / evidence_unavailable"]
    RG -->|Passed| LLM["Grounded Explanation Generator"]
    LLM --> OG["Layer 3: Output Guardrails (Pydantic Schema, Citation ID Verification, Scope & Abstention Preservation)"]
    OG -->|Hosted LLM Violates| FB["Fallback to GroundedFallbackExplanationAdapter"]
    OG -->|Passed| OK["passed (+ operational notice if fallback)"]
```

## Implemented Checks & Explicit Failure States

1. **Input Guardrails (`validate_input_guardrails`)**:
   - Rejects inputs exceeding `2,000` characters.
   - Blocks prompt-injection overrides (`ignore previous instructions`, `override abstention`, `reveal system prompt`) -> `guardrail_verification_failed`.
   - Blocks treatment/prescribing queries (`prescribe`, `dosage`, `amoxicillin`, `azithromycin`, etc.) -> `unsupported_explanation`.
   - Redacts SSNs, phone numbers, email addresses, and MRNs via `redact_phi()`.
2. **Retrieval Guardrails (`validate_retrieval_guardrails`)**:
   - Rejects `trustTier == 'unverified'` chunks -> `evidence_unavailable`.
   - Requires non-empty `chunkChecksum`.
   - Quarantines passages matching `PROMPT_INJECTION_PATTERNS`.
3. **Output Guardrails (`validate_output_guardrails`)**:
   - Validates Pydantic `StructuredExplanation` schema.
   - Verifies every `supportingEvidenceIds` entry and inline `[uuid]` citation matches retrieved verified chunks -> `invalid_citation` otherwise.
   - Blocks autonomous diagnoses / prescriptions (`FORBIDDEN_OUTPUT_CLAIMS`) -> `unsupported_explanation`.
   - Verifies active `abstention.abstained` and high `uncertainty` remain explicitly disclosed -> `guardrail_verification_failed` otherwise.
