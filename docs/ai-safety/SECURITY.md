# MedAdapt AI — Security & Privacy Architecture

> **Regulatory Notice**: Technical security and privacy controls implemented here support research governance only. They do **NOT** constitute HIPAA, GDPR, India DPDP Act, FDA SaMD, CE, or CDSCO compliance certification.

## 1. Authentication, Authorization & Transport Controls
- **HttpOnly JWT Cookies**: Access (`15m`) and rotating/blacklisted refresh (`2d`) tokens live exclusively in `HttpOnly` cookies (`SameSite=Lax`, `Secure=True` in prod).
- **CSRF & Clickjacking**: `CsrfViewMiddleware` + `X_FRAME_OPTIONS='DENY'` + `CORS_ALLOW_ALL_ORIGINS=False` + `SECURE_REFERRER_POLICY='strict-origin-when-cross-origin'`.
- **RBAC & Object Ownership**: `CustomUser.role` (`clinician`, `reviewer`, `admin`) + active-user enforcement + strict case-owner checks (`safe-15`: zero cross-user leakage).
- **Rate Limiting**: Scoped DRF throttles on `auth_login` (`15/min`), `auth_signup` (`10/hr`), `inference` (`30/hr`), `stt` (`30/hr`), `actions` (`120/hr`).

## 2. Upload, Prompt-Injection & Data-Minimization Safeguards
- **Upload Magic Bytes & Bombs**: `ScanQualityGuardian` validates `PNG`/`JPEG` headers, PIL container integrity, pixel bounds (`<=25M` pixels, `<=10MB` bytes), and strips original filenames from metadata.
- **RAG & LLM Guardrails**: Input prompt-injection detection (with zero-width obfuscation normalization), prescriptive query refusal, SHA-256 chunk checksum verification, allowlisted domains only, and output citation-ID validation.
- **Log Redaction**: `SensitiveDataFilter` + `JsonFormatter` scrub `Bearer` tokens, passwords, cookies, and API keys while propagating `X-Request-ID`.
- **Audit Integrity**: Append-only SHA-256 hash-chained `AnalysisEvent` records verified via `/api/analyses/<id>/audit-verify` and `manage.py verify_audit_chains`.
