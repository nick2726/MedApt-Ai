# MedAdapt AI — Adaptive Clinical Imaging Decision Support

[![CI](https://github.com/nick2726/Techgium/actions/workflows/ci.yml/badge.svg)](https://github.com/nick2726/Techgium/actions/workflows/ci.yml)
![Stack](https://img.shields.io/badge/Stack-Next.js%2015%20%7C%20Django%205.2%20%7C%20PostgreSQL%2016-2563EB)
![Status](https://img.shields.io/badge/Scope-Non--Clinical%20Research%20Prototype-b45309)

MedAdapt AI is an adaptive chest-radiograph decision-support research platform built for the **10th Edition TECHgium** challenge. It decouples **immutable imaging model findings, uncertainty, and safety boundaries** from **context-adaptive clinical presentation**, combining a Next.js 15 TypeScript workstation (`xraysetu/`), a Django 5.2 DRF backend (`backend/core/`), pre-inference scan quality screening, MC Dropout uncertainty abstention, multi-method explainability, citation-verified hybrid RAG, immutable SHA-256 audit chains, and a controlled 4-condition Human-AI study workspace.

> **Clinical Safety & Research Disclosure:** MedAdapt AI is an unvalidated academic/hackathon research prototype (`clinical_validation_status: unvalidated_research_prototype`, `training_provenance_status: unknown_bundled_artifact`). It is **not** a cleared medical device (FDA, CE, or CDSCO), does **not** certify HIPAA/GDPR/DPDP clinical compliance, and **must not** be used for standalone diagnosis, triage, or clinical care.

---

## Table of Contents

- [Core Capabilities](#core-capabilities)
- [System Architecture](#system-architecture)
- [Repository Structure](#repository-structure)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
  - [Option 1: Docker Compose (Recommended)](#option-1-docker-compose-recommended)
  - [Option 2: Local Development](#option-2-local-development)
- [Environment Configuration](#environment-configuration)
- [API & Route Surface](#api--route-surface)
- [Verification, Tests & Measured Benchmarks](#verification-tests--measured-benchmarks)
- [Known Limitations](#known-limitations)
- [Documentation Index](#documentation-index)

---

## Core Capabilities

| Pillar | What Is Implemented & Verified |
|---|---|
| **Adaptive Intelligence Engine** | Deterministic `policy-v3.0-deterministic` adapts density, explanation depth, section order, and terminology across `focused_review`, `detailed_review`, `teaching`, and `specialist_review` while keeping underlying model findings, uncertainty, and warnings invariant (`48 / 48` policy invariants passed). |
| **Scan Quality Guardian** | 4-stage pre-inference checks for file integrity, dimensions, exposure/sharpness/clipping, and color/out-of-domain inputs before running the classifier. |
| **Uncertainty & Abstention** | 12-pass MC Dropout predictive entropy with non-bypassable `uncertain_finding` and `quality_rejected` abstention states (`bundled-pneumonia-cnn-v1`, raw uncalibrated sigmoid). |
| **Post-Hoc Explainable AI** | Model-derived Grad-CAM, Grad-CAM++, Occlusion, and Integrated Gradients (`localization.py`) with interactive viewer controls (zoom, contrast, brightness, polarity inversion, side-by-side comparison, keyboard shortcuts) and explicit segmentation disclaimers. |
| **Grounded Hybrid RAG & Guardrails** | Allowlisted open-access medical corpus (`WHO`, `NICE`, `CDC`, `Fleischner`, `PMC`, `MedAdapt Protocol`) indexed via BM25 + deterministic dense vectors (`biomedical-hybrid-dense-v1`), RRF + multi-signal reranking, `corpus_vocab` OOD detection, zero-width/prompt-injection guardrails, and deterministic fallback explanations. |
| **Human-in-the-Loop & Replay** | Clinician question, accept, reject, correction, and disagreement records persisted separately from immutable AI findings inside append-only SHA-256 hash-chained `AnalysisEvent` trails (`/dashboard/audit`). |
| **4-Condition Human-AI Evaluation** | Blinded crossover study suite (`/dashboard/evaluation-study`) comparing `Human Only`, `AI Only`, `Static AI + Human`, `Adaptive w/o RAG`, and `Adaptive AI + Human` with SUS/NASA-TLX questionnaires, Wilson CIs, and exact McNemar statistics, integrated into `/dashboard/analytics`. |
| **Isolated Interactive Demo** | Zero-signup synthetic fixture workspace (`/demo`) showcasing 8 guided safety and workflow scenarios cleanly isolated from live clinical research data. |

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 15 App (xraysetu/)"] -->|HttpOnly JWT + CSRF + X-Request-ID| API["Django 5.2 DRF (backend/core/)"]
    API --> AUTH["auth_service (HttpOnly Cookies, RBAC, Throttles)"]
    API --> IMG["imaging_service (Quality Guardian -> CNN -> MC Dropout -> Abstain -> XAI)"]
    IMG --> POL["ContextPolicyEngine (4 Presentation Modes)"]
    IMG --> GRD["Guardrails (Input / Retrieval / Output Verification)"]
    API --> RAG["knowledge_service (BM25 + Dense Vector RRF + Reranker)"]
    API --> EVAL["research_eval (4-Condition Study & Benchmarks)"]
    IMG & RAG & EVAL --> DB[("PostgreSQL 16 (Prod) / SQLite (Dev)")]
```

---

## Repository Structure

```text
├── .github/workflows/ci.yml   # Automated lint, typecheck, tests, build, security & secret scans
├── backend/core/              # Django 5.2 DRF API, ML pipeline, hybrid RAG, migrations & benchmarks
│   ├── auth_service/          # Custom user model, RBAC, Google OAuth, HttpOnly JWT + CSRF views
│   ├── core/                  # Settings, env validation, structured JSON logging, health probes
│   ├── imaging_service/       # Quality Guardian, CNN loader/predict, MC Dropout, XAI, copilot, MCP, replay
│   ├── knowledge_service/     # Curated corpus ingestion, BM25 + dense vector hybrid search & reranking
│   └── research_eval/         # Controlled Human-AI study engine & Phase 5 reproducible benchmarks
├── xraysetu/                  # Next.js 15 TypeScript web application & workstation UI
│   ├── app/                   # App Router pages (public landing, /demo, /dashboard/* clinical suite)
│   ├── components/            # AppShell navigation, ClinicalCaseWorkspace, HeatmapViewer, UI primitives
│   ├── hooks/                 # Cookie-verified auth state hook
│   ├── lib/ & utils/          # API client (auto CSRF recovery), adapters, DICOM inspection, conflict utils
│   └── public/                # Static brand & workstation visual assets
├── docs/                      # Organized technical, safety, protocol, UX, phase & audit documentation
│   ├── architecture/          # System, API, adaptive engine, RAG, XAI & deployment specs
│   ├── ai-safety/             # Model cards, dataset card, guardrails & security audits
│   ├── evaluation/            # Benchmarks, study protocols, stats & reproducibility guides
│   ├── protocols/             # Clinical, fairness, human-AI study & deployment security checklists
│   ├── ux/                    # Design system, component library, accessibility & UI audits
│   ├── phases/                # Phase 1–5 implementation & verification records
│   ├── hackathon/             # TECHgium alignment, competitive analysis, cost model & judge prep
│   └── reports/               # Audits including FINAL_INDEPENDENT_JUDGE_REPORT.md
├── scripts/                   # Local shell helper scripts (start-app.sh, start-dev.sh, stop-app.sh)
├── docker-compose.yml         # PostgreSQL 16 + Django Gunicorn + Next.js standalone orchestration
├── .env.example               # Top-level Compose environment template
├── .gitattributes             # Cross-platform LF enforcement for shell/CI scripts & binary rules
└── .gitignore                 # Guards secrets, SQLite DBs, local virtualenvs & build caches
```

---

## Technology Stack

- **Frontend (`xraysetu/`):** Next.js `15.3.1` (`output: 'standalone'`), React `19`, TypeScript `5`, Tailwind CSS `3`, Recharts, Lucide React, Vitest + React Testing Library, ESLint (`next/core-web-vitals`).
- **Backend (`backend/core/`):** Python `3.11.6`, Django `5.2`, Django REST Framework `3.16`, SimpleJWT (HttpOnly cookie delivery + refresh rotation/blacklisting), TensorFlow `2.19.0`, Pydantic `2`, NumPy, scikit-learn, Pillow, WhiteNoise, Gunicorn.
- **Database:** PostgreSQL 16 (`docker-compose.yml` / `DATABASE_URL`) or SQLite (`db.sqlite3` default when `DATABASE_URL` is omitted).

---

## Getting Started

### Option 1: Docker Compose (Recommended)

```powershell
Copy-Item .env.example .env
# Edit DJANGO_SECRET_KEY (>= 32 chars) and POSTGRES_PASSWORD in .env
docker compose up --build
```

- **Frontend UI:** `http://localhost:3000`
- **Backend API:** `http://localhost:8000` (auto-runs migrations, seeds the curated knowledge base, and exposes `/health/` and `/ready/` probes)

> For HTTPS reverse-proxy production deployments, set `DJANGO_SECURE_SSL_REDIRECT=true` and `DJANGO_COOKIE_SECURE=true` with explicit production hosts/origins in `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`.

### Option 2: Local Development

**1. Backend (`backend/core`)**

```powershell
cd backend/core
py -3.11 -m venv .venv311
.\.venv311\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

$env:DJANGO_SECRET_KEY = "development-only-change-me-at-least-32-chars"
$env:DJANGO_DEBUG = "true"
python manage.py migrate
python manage.py seed_knowledge_base
python manage.py runserver 127.0.0.1:8000
```

**2. Frontend (`xraysetu`)**

```powershell
cd xraysetu
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3000/demo` for the isolated zero-signup synthetic sandbox).

---

## Environment Configuration

Templates are provided at [`.env.example`](.env.example), [`backend/core/.env.example`](backend/core/.env.example), and [`xraysetu/.env.example`](xraysetu/.env.example). Never commit `.env` or `.env.local` files.

| Variable | Scope | Purpose | Default / Example |
|---|---|---|---|
| `DJANGO_SECRET_KEY` | Backend | Cryptographic signing key (>= 32 chars in non-debug mode) | Required in non-debug |
| `DJANGO_DEBUG` | Backend | Enables local debug behavior when `true` | `false` |
| `DJANGO_SECURE_SSL_REDIRECT` | Backend | Enforces HTTPS redirects + HSTS headers when `true` | `true` (`false` in HTTP Compose) |
| `DJANGO_COOKIE_SECURE` | Backend | Sets `Secure` attribute on auth/CSRF cookies | `true` (`false` in HTTP Compose) |
| `DJANGO_ALLOWED_HOSTS` | Backend | Comma-separated allowed hostnames | `localhost,127.0.0.1,backend` |
| `DATABASE_URL` | Backend | PostgreSQL connection URI (uses local SQLite if unset) | `postgresql://...@db:5432/medadapt_ai` |
| `CORS_ALLOWED_ORIGINS` | Backend | Explicit browser origins permitted for credentialed CORS | `http://localhost:3000` |
| `CSRF_TRUSTED_ORIGINS` | Backend | Explicit origins permitted for CSRF-protected writes | `http://localhost:3000` |
| `RAG_ENABLED` / `MCP_ENABLED` | Backend | Fail-closed integration flags (disabled until configured) | `false` |
| `NEXT_PUBLIC_API_URL` | Frontend | Backend API base URL used by `apiClient.ts` | `http://localhost:8000` |

---

## API & Route Surface

- **Public UI Routes:** `/`, `/about`, `/contact`, `/demo`, `/login`, `/register`
- **Authenticated Workspace Routes:** `/dashboard`, `/dashboard/analysis/new`, `/dashboard/cases`, `/dashboard/cases/[id]`, `/dashboard/reviews`, `/dashboard/evidence`, `/dashboard/evaluation-study`, `/dashboard/analytics`, `/dashboard/models`, `/dashboard/knowledge-base`, `/dashboard/audit`, `/dashboard/settings` *(plus compatibility routes `/analyze`, `/result`, `/evaluation`, `/knowledge-base`, `/review-queue`, `/diagnostic`)*
- **Core Backend Endpoints:** `/health/`, `/ready/`, `/auth/*` (`signup`, `login`, `logout`, `refresh`, `profile`, `csrf`, Google OAuth), `/api/diagnosis/multimodal`, `/api/analyses/*` (actions, copilot, replay), `/api/review-queue/*`, `/api/knowledge/*`, `/api/research/*`, `/api/evaluation/*` — full schemas documented in [API_DOCUMENTATION.md](docs/architecture/API_DOCUMENTATION.md).

---

## Verification, Tests & Measured Benchmarks

Run full verification locally using the project's virtual environment and Node toolchain:

```powershell
# Backend Checks, Production Deploy Audit, Migrations, Full Tests & Benchmarks
cd backend/core
.\.venv311\Scripts\python.exe manage.py check --deploy
.\.venv311\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv311\Scripts\python.exe manage.py test
.\.venv311\Scripts\python.exe manage.py run_phase5_benchmarks --suite all

# Frontend Lint, Typecheck, Unit/Component Tests & Production Build
cd xraysetu
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

### Verified Test & Benchmark Snapshot

- **Backend (`backend/core`):** `117` Django unit/integration/security tests passing; `manage.py check --deploy` (`0` issues under HTTPS production flags); `makemigrations --check --dry-run` (`No changes detected`).
- **Frontend (`xraysetu`):** `npm run lint` (`0` errors/warnings), `tsc --noEmit` (exit `0`), **`33` Vitest files / `72` tests passing**, and `next build` generating all **`28/28` routes** cleanly.
- **Adaptive Policy (`phase5_benchmark_report.json`):** **`48 / 48`** invariant combinations (`100.0%`, `4.29 ms`) verified across 4 modes × 4 clinical settings × 3 case profiles.
- **RAG Ablation (`phase5-rag-curated-v1`, `12` queries):** `1.0` citation correctness, `0.0` unsupported claims, `1.0` appropriate abstention (`3/3`), `0.7222` Recall@3 (`0.7778` Recall@5), `0.8333` MRR, `0.7956` nDCG with `hybrid_rerank`.
- **Safety & Guardrails:** **`17 / 17`** safety scenarios passed (`1.0`), `0.0` false-positive guardrail blocks.
- **Measured Runtime:** Backend DB + RAG + Policy + Guardrail throughput **`37.15 ops/sec`** (`23.224 ms` mean RAG E2E, `0.0%` errors); CPU TensorFlow reference imaging pipeline **`2,828.38 ms`** E2E mean (`63.02 ms` warm CNN inference, `2,273.78 ms` 4-method XAI).

---

## Known Limitations

- **Unvalidated Imaging Weights:** `bundled-pneumonia-cnn-v1` is a `150×150` single-channel binary pneumonia classifier (`unknown_bundled_artifact`) returning raw uncalibrated sigmoid scores. Held-out patient-level AUROC/sensitivity rows remain `unavailable` until evaluated against an external labelled clinical cohort.
- **Prospective Human-AI Study Pending:** Controlled experiment workflows and crossover randomization are implemented and tested (`research_eval`), but zero real clinician participant reads are enrolled yet.
- **Container & Scale Disclosure:** High-volume daily tables (`100`–`10,000` analyses/day) in `phase5_benchmark_report.json` are cost/compute projections (`loadTested: false`), and live multi-container `docker compose up --build` verification should be run against your target Docker Engine before hosted rollout.

---

## Documentation Index

- **Reports & Audits:** [FINAL_INDEPENDENT_JUDGE_REPORT.md](docs/reports/FINAL_INDEPENDENT_JUDGE_REPORT.md) · [FINAL_PROJECT_AUDIT.md](docs/reports/FINAL_PROJECT_AUDIT.md) · [FINAL_HACKATHON_READINESS.md](docs/reports/FINAL_HACKATHON_READINESS.md)
- **Architecture & API:** [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) · [API_DOCUMENTATION.md](docs/architecture/API_DOCUMENTATION.md) · [EXPLAINABLE_AI.md](docs/architecture/EXPLAINABLE_AI.md) · [ADAPTIVE_ENGINE.md](docs/architecture/ADAPTIVE_ENGINE.md) · [RAG_ARCHITECTURE.md](docs/architecture/RAG_ARCHITECTURE.md) · [DEPLOYMENT.md](docs/architecture/DEPLOYMENT.md)
- **AI, Safety & Protocols:** [MODEL_CARD.md](docs/ai-safety/MODEL_CARD.md) · [BACKEND_MODEL_CARD.md](docs/ai-safety/BACKEND_MODEL_CARD.md) · [AI_SAFETY.md](docs/ai-safety/AI_SAFETY.md) · [GUARDRAILS.md](docs/ai-safety/GUARDRAILS.md) · [SECURITY.md](docs/ai-safety/SECURITY.md) · [CLINICAL_EVALUATION_PROTOCOL.md](docs/protocols/CLINICAL_EVALUATION_PROTOCOL.md) · [HUMAN_AI_STUDY_PROTOCOL.md](docs/protocols/HUMAN_AI_STUDY_PROTOCOL.md) · [FAIRNESS_PROTOCOL.md](docs/protocols/FAIRNESS_PROTOCOL.md) · [SECURITY_DEPLOYMENT.md](docs/protocols/SECURITY_DEPLOYMENT.md)
- **Evaluation & Limitations:** [RAG_EVALUATION.md](docs/evaluation/RAG_EVALUATION.md) · [AI_SAFETY_BENCHMARK.md](docs/ai-safety/AI_SAFETY_BENCHMARK.md) · [BENCHMARK_RESULTS.md](docs/evaluation/BENCHMARK_RESULTS.md) · [FAILURE_ANALYSIS.md](docs/ai-safety/FAILURE_ANALYSIS.md) · [KNOWN_LIMITATIONS.md](docs/architecture/KNOWN_LIMITATIONS.md) · [REPRODUCIBILITY_GUIDE.md](docs/evaluation/REPRODUCIBILITY_GUIDE.md)
- **UX, Phases & Strategy:** [DESIGN_SYSTEM.md](docs/ux/DESIGN_SYSTEM.md) · [DEMO_GUIDE.md](docs/ux/DEMO_GUIDE.md) · [PROBLEM_STATEMENT_ALIGNMENT.md](docs/hackathon/PROBLEM_STATEMENT_ALIGNMENT.md) · [BUSINESS_MODEL.md](docs/hackathon/BUSINESS_MODEL.md) · [COMPETITIVE_ANALYSIS.md](docs/hackathon/COMPETITIVE_ANALYSIS.md) · [COST_AND_SCALABILITY.md](docs/hackathon/COST_AND_SCALABILITY.md) · [HACKATHON_PRESENTATION.md](docs/hackathon/HACKATHON_PRESENTATION.md) · [JUDGE_DEMO_SCRIPT.md](docs/hackathon/JUDGE_DEMO_SCRIPT.md) · [JUDGE_QA.md](docs/hackathon/JUDGE_QA.md)
