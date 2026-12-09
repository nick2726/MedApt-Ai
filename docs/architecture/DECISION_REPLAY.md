# Decision Replay & Explainable Orchestration — MedAdapt AI

Backend module: `backend/core/imaging_service/replay.py`  
Endpoint: `GET /api/analyses/<uuid:analysis_id>/replay`  
Frontend UI: [`DecisionReplayPanel.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/DecisionReplayPanel.tsx)

## Reconstructed Case Snapshot & Timeline

`build_decision_replay(analysis)` reconstructs the full observable lifecycle for authorized users (`_workflow_queryset`), exposing zero hidden model chain-of-thought:

| Replay Section | Contents |
|---|---|
| `auditChainIntegrity` | Real-time SHA-256 hash chain verification via `AnalysisEvent.verify_chain()` (`valid`, `eventCount`, `legacyEvents`) |
| `modelGovernance` | `modelId`, `modelName`, `modelVersion`, `preprocessingVersion`, `contextPolicyVersion`, `explanationVersion`, `retrievalConfiguration` |
| `clinicalContextSnapshot` | `assistanceContext`, `inputQualityAssessment`, immutable `originalModelFindings` (`rawScore`, `predictions`, `calibration`, `uncertainty`, `abstention`, `analysisStatus`) |
| `evidenceRetrievedIds` | Ordered unique list of verified citation IDs surfaced across policy switches, retrieval, copilot turns, and disagreements |
| `guardrailVerifications` | Chronological guardrail verdict ledger across interactions |
| `clinicianCollaboration` | `humanReviewStatus`, `reviewAgreement`, `finalDecision`, `copilotTurnCount`, `disagreementCount`, and versioned `disagreements` |
| `timeline` | Sequence-ordered `AnalysisEvent` stream with `sequence`, `eventType`, `actor`, `requestId`, `details`, `eventHash`, `previousHash`, `timestamp` |
