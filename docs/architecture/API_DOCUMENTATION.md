# MedAdapt AI — API Documentation

All endpoints are served from Django (`http://127.0.0.1:8000`) and return structured JSON with `X-Request-ID`. Cookie-authenticated state-changing endpoints require `X-CSRFToken`.

## Health & Observability
- `GET /health/` — Lightweight liveness check (`200 ok`).
- `GET /ready/` — Verifies DB connectivity, `knowledgeCorpusDocs` count, integration status (`ragEnabled`, `mcpEnabled`, `externalLlmConfigured`), and model artifact availability (`200 ready` / `503 not_ready`).

## Authentication (`/auth/`)
- `GET /auth/csrf/` — Issues CSRF cookie & token.
- `POST /auth/signup/`, `POST /auth/login/`, `POST /auth/logout/`, `POST /auth/refresh/` — HttpOnly JWT lifecycle with rotation/blacklist.
- `GET /auth/profile/`, `GET /auth/session/` — Current user identity & role.
- `GET /auth/google/start/`, `GET /auth/google/callback/` — Optional Google OAuth2 (disabled unless env vars set).

## Imaging, Adaptive Assistance, RAG & HITL (`/api/`)
- `POST /api/diagnosis/multimodal` — Quality-gated, uncertainty-aware radiograph analysis + clinical heuristics.
- `POST /api/upload-scan` — Upload/multimodal scan entrypoint.
- `GET /api/analyses/<uuid:analysis_id>` — Fetch persisted analysis + `auditEvents` + `auditIntegrity` (owner/reviewer RBAC).
- `GET /api/analyses/<uuid:analysis_id>/audit-verify`, `/replay` — Hash-chain tamper verification & chronological decision replay.
- `POST /api/analyses/<uuid:analysis_id>/actions`, `/disagreements`, `/adapt-mode`, `/copilot` — Clinician review, disagreement capture, context-mode switching, and grounded Q&A.
- `GET /api/review-queue`, `POST /api/review-queue/<uuid:analysis_id>/workflow` — Review queue triage & assignment.
- `GET /api/evaluation/summary`, `POST /api/evaluation/run`, `GET|POST /api/evaluation/cases` — Patient-level labelled CSV evaluation.
- `GET|POST /api/mcp/tools` — Read-only allowlisted MCP router (`MCP_ENABLED=false` fail-closed default).

## Knowledge Base (`/api/knowledge/`)
- `GET|POST /api/knowledge/documents`, `POST /api/knowledge/documents/<uuid:doc_id>/deprecate` — Curated corpus management.
- `POST /api/knowledge/search`, `GET /api/knowledge/evaluate` — Hybrid RAG retrieval & benchmark summary.

## Controlled 4-Condition Evaluation (`/api/research/`)
- `GET|POST /api/research/experiments`, `POST .../cases`, `POST .../participants`, `POST .../assign`, `POST .../run-ai-only`, `GET .../metrics`.
- `GET /api/research/sessions`, `GET /api/research/sessions/<id>`, `POST .../adapt-mode`, `POST .../copilot`, `POST .../submit`.
- `GET|POST /api/research/benchmarks` — Persist/query `BenchmarkRun` results.
