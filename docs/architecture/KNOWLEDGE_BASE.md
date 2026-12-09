# Clinical Knowledge Base & Ingestion Governance — MedAdapt AI

Backend modules: `backend/core/knowledge_service/models.py`, `ingestion.py`, `seed_corpus.py`, `views.py`  
Frontend UI: [`/knowledge-base`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/knowledge-base/page.tsx)

## Schema (`knowledge_service`)

- `KnowledgeSource`: Organization, base URL, `allowed_domains`, `is_allowlisted`, `trust_tier` (`authoritative_guideline`, `peer_reviewed_research`, `institutional_protocol`, `unverified`), `license_summary`, `freshness_max_days` (default `730`).
- `KnowledgeDocument`: Title, publishing organization, authors, `publication_date`, `version`, `source_url`, `doi_or_identifier`, `section_headings`, `document_type`, `research_scope`, `licensing_info`, `raw_format`, `content_checksum` (SHA-256), `is_active`, `is_deprecated`, `supersedes` self-FK, `ingested_at`, `last_verified_at`.
- `DocumentChunk`: Parent section reference (`parent_section_id`), `section_heading`, normalized text, token/character lengths, `chunk_checksum`, and full citation provenance metadata JSON.
- `ChunkEmbedding`: Cached `(embedding_model, embedding_version, content_checksum)` L2-normalized vector.

## Ingestion Controls

| Format | Parser Strategy | Safeguards |
|---|---|---|
| `markdown` | Heading hierarchy (`#`–`####`) + overlapping window chunker (`140` tokens, `30` overlap) | Deduplicates chunks via SHA-256 checksums |
| `html` | Stdlib `HTMLParser` stripping `<script>`, `<style>`, `<iframe>`, comments | Preserves `<h1>`–`<h4>` headings; filters injection markup |
| `pdf` | Optional `pypdf` or pure-Python `FlateDecode` zlib text-operator extractor (`Tj`/`TJ`) | Fails closed (`ValueError`) on invalid headers or unreadable streams |
| `text` / `json` | Structured section extractor & plain text normalization | Normalizes whitespace and preserves heading structure |

- **Allowlisting (`ALLOWLISTED_ORGANIZATIONS`)**: Only vetted research/guideline domains (`who.int`, `nice.org.uk`, `cdc.gov`, `ncbi.nlm.nih.gov`, `pmc.ncbi.nlm.nih.gov`, `pubs.rsna.org`, `institutional.local`) pass allowlist checks automatically.
- **Starter Curated Corpus (`seed_default_corpus`)**: 6 idempotent, transparent `reference_summary` documents (never fabricated verbatim guidelines), yielding 12 chunks.
- **API Endpoints**:
  - `GET /api/knowledge/documents` (authenticated)
  - `POST /api/knowledge/documents` (reviewer/admin role enforced via `has_reviewer_privileges`, HTTP `403` otherwise)
  - `POST /api/knowledge/documents/<uuid>/deprecate` (reviewer/admin role enforced)
  - `POST /api/knowledge/search` (authenticated hybrid search)
