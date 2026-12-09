# MedAdapt AI — Reproducibility Guide

## 1. Environment & Prerequisites

- **OS Tested**: Windows (`Windows-10-10.0.26300-SP0`), `12` CPU cores, CPU-only
- **Backend Python**: `3.11.6` virtual environment at `backend/core/.venv311`
- **Frontend Node/Next.js**: Next.js `16.2.1` + Vitest in `xraysetu/`

## 2. Database Setup & Migrations

```powershell
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\backend\core
.\.venv311\Scripts\python.exe manage.py migrate
.\.venv311\Scripts\python.exe manage.py makemigrations --check --dry-run
```

## 3. Running Reproducible Phase 5 Benchmarks (CLI)

Execute all 4 automated suites (`adaptive`, `rag`, `safety`, `performance`), persist `BenchmarkRun` rows, and export `backend/core/phase5_benchmark_report.json`:

```powershell
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\backend\core
.\.venv311\Scripts\python.exe manage.py run_phase5_benchmarks --suite all
```

Single-suite execution (`--suite adaptive`, `--suite rag`, `--suite safety`, `--suite performance`) and custom `--output` filename are supported.

## 4. Running Full Test Suites & Builds

```powershell
# Backend full Django checks + tests
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\backend\core
.\.venv311\Scripts\python.exe manage.py check
.\.venv311\Scripts\python.exe manage.py test

# Frontend TypeScript check, Vitest, and Next.js production build
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\xraysetu
npm run typecheck
npm test -- --run
npm run build
```

## 5. Launching the Application

```powershell
# Terminal 1 — Django Backend (http://127.0.0.1:8000)
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\backend\core
.\.venv311\Scripts\python.exe manage.py runserver 127.0.0.1:8000

# Terminal 2 — Next.js Frontend (http://127.0.0.1:3000)
cd D:\Techgium\Xray-Setu-master\Xray-Setu-master\xraysetu
npm run dev
```
