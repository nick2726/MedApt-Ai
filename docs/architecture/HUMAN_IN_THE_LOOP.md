# Human-in-the-Loop Collaboration & Disagreement Resolution — MedAdapt AI

Backend modules: `backend/core/imaging_service/models.py`, `serializers.py`, `views.py`, `phase3_views.py`  
Frontend UI: `xraysetu/app/result/page.tsx`, `xraysetu/app/review-queue/page.tsx`

## Controlled Review State Machine

```mermaid
stateDiagram-v2
    [*] --> unreviewed: "Analysis Created"
    unreviewed --> under_review: "start_review"
    under_review --> accepted: "accept"
    under_review --> corrected: "correct (reason + finding required)"
    under_review --> rejected: "reject (reason required)"
    under_review --> additional_review_requested: "request_additional_review / escalated disagreement"
    additional_review_requested --> under_review: "start_review"
    accepted --> reviewed: "mark_reviewed"
    corrected --> reviewed: "mark_reviewed"
    rejected --> reviewed: "mark_reviewed"
    reviewed --> finalized: "finalize (immutable lock)"
```

- **Finalization Lock**: Once `human_review_status == 'finalized'`, further mutations via `/actions`, `/workflow`, or `/disagreements` return HTTP `409 Conflict`.
- **Immutable Original Model Output**: `Analysis.model_output` is never overwritten by clinician actions or disagreements.

## Doctor–AI Disagreement Workflow (`POST/GET /api/analyses/<uuid:analysis_id>/disagreements`)

When a clinician disputes or corrects a finding:
1. `DisagreementRecord` persists an explicit versioned record capturing `original_model_snapshot` (raw score, predictions, uncertainty, abstention), `clinician_assessment`, `clinician_observation`, `disagreement_reasons`, `supporting_evidence_ids`, and optional `escalated_for_review` (`additional_review_requested`).
2. `CuratedFeedbackRecord` captures de-identified feedback (`image_sha256`, `original_model_score`, `clinician_label`, `uncertainty_level`, `is_approved_for_research = False`) for future offline governance.
3. **Zero Automatic Retraining**: Verified via `/api/feedback-dataset` (`autoRetrainingEnabled: false`).
