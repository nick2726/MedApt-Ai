# Restricted Read-Only MCP Integration — MedAdapt AI

Backend module: `backend/core/imaging_service/mcp_tools.py`  
Endpoint: `GET/POST /api/mcp/tools` (`mcp_tools_endpoint`)

## Justification & Scope

Model Context Protocol (MCP) interoperability is justified **solely for standardized, read-only lookup** of approved literature, document provenance, model cards, evaluation benchmarks, and authorized case summaries by compliant external research clients. Allowing arbitrary MCP write tools in a clinical decision-support prototype introduces severe safety and compliance risk; therefore, all state mutations, model overrides, and external web fetches are blocked.

## Allowlisted Read-Only Tools (`ALLOWLISTED_MCP_TOOLS`)

| Tool Name | Input Schema (`Pydantic`) | Capability | Security Controls |
|---|---|---|---|
| `search_approved_kb` | `SearchKBArgs` (`query`, `topK <= 8`, `mode`) | Hybrid search over allowlisted chunks | `redact_phi()` applied to query before retrieval |
| `get_evidence_metadata` | `EvidenceMetaArgs` (`documentId`) | Inspect DOI, checksum, license, freshness | Read-only provenance inspection |
| `lookup_model_card` | `EmptyArgs` | Active artifact SHA-256, limits, architecture | Non-secret metadata only |
| `lookup_evaluation_summary` | `EmptyArgs` | System benchmark + clinical status | Reports `unavailable` without labelled data |
| `read_case_summary` | `ReadCaseSummaryArgs` (`analysisId`) | Read case quality, score, uncertainty, review state | Case ACL + emits `mcp_tool_invoked` audit event |

## Hardening Guarantees
- **Tool Allowlist Enforcement**: Unknown or write tool names return HTTP `403` (`blocked_unallowlisted_tool`).
- **Schema Validation**: Invalid arguments return HTTP `400` (`invalid_arguments`).
- **Untrusted Data Framing**: Every response embeds `untrustedExternalDataWarning` reminding callers that tool data cannot override guardrails or clinical authority.
- **Auth & Rate Limiting**: Protected by `CookieJWTAuthentication`, `IsAuthenticated`, CSRF, and `ScopedRateThrottle` (`actions`).
