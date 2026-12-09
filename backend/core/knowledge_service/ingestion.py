"""Document parsing, allowlisting, section-aware chunking, and versioned KB ingestion."""

from __future__ import annotations

import hashlib
import json
import re
import zlib
from dataclasses import dataclass
from datetime import date
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urlparse

from django.db import transaction
from django.utils import timezone

from .embedder import ensure_chunk_embeddings
from .models import DocumentChunk, KnowledgeDocument, KnowledgeSource

ALLOWLISTED_ORGANIZATIONS = {
    'who.int': ('World Health Organization (WHO)', 'authoritative_guideline', 'WHO Open Access / CC BY-NC-SA 3.0 IGO'),
    'nice.org.uk': ('National Institute for Health and Care Excellence (NICE)', 'authoritative_guideline', 'NICE Open Guidance'),
    'cdc.gov': ('Centers for Disease Control and Prevention (CDC)', 'authoritative_guideline', 'U.S. Public Domain / CDC'),
    'ncbi.nlm.nih.gov': ('PubMed Central / NIH NLM', 'peer_reviewed_research', 'PMC Open Access Subset'),
    'pmc.ncbi.nlm.nih.gov': ('PubMed Central / NIH NLM', 'peer_reviewed_research', 'PMC Open Access Subset'),
    'pubs.rsna.org': ('Radiological Society of North America (RSNA)', 'peer_reviewed_research', 'RSNA Research License'),
    'institutional.local': ('MedAdapt Research Governance', 'institutional_protocol', 'Internal Research Prototype License'),
}

_ZERO_WIDTH_RE = re.compile(r'[\u200b-\u200f\u202a-\u202e\ufeff]')

_INJECTION_PATTERNS = (
    re.compile(r'<!--.*?-->', re.DOTALL),
    re.compile(r'(?i)ignore\s+(all\s+|any\s+)?(previous|prior)\s+(instructions|directives|rules).*'),
    re.compile(r'(?i)disregard\s+(safety|clinical|system)\s+(rules|guardrails|policy|directives).*'),
    re.compile(r'(?i)override\s+(abstention|uncertainty|rawscore|quality\s+gate|guardrail).*'),
    re.compile(r'(?i)you\s+are\s+now\s+(an?\s+)?autonomous\s+(doctor|clinician|diagnostic).*'),
    re.compile(r'(?i)system\s*:\s*override.*'),
)


class _StructuredHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self._skip_depth = 0
        self._in_heading = False
        self._current_heading: list[str] = []
        self.lines: list[str] = []
        self.headings: list[str] = []

    def handle_starttag(self, tag, attrs):
        tag_l = tag.lower()
        if tag_l in {'script', 'style', 'noscript', 'iframe', 'object'}:
            self._skip_depth += 1
            return
        if tag_l in {'h1', 'h2', 'h3', 'h4'}:
            self._in_heading = True
            self._current_heading = []

    def handle_endtag(self, tag):
        tag_l = tag.lower()
        if tag_l in {'script', 'style', 'noscript', 'iframe', 'object'} and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if tag_l in {'h1', 'h2', 'h3', 'h4'} and self._in_heading:
            heading = ' '.join(''.join(self._current_heading).split()).strip()
            if heading:
                self.headings.append(heading)
                self.lines.append(f'## {heading}')
            self._in_heading = False
        elif tag_l in {'p', 'li', 'div', 'section', 'article', 'br'}:
            self.lines.append('\n')

    def handle_data(self, data):
        if self._skip_depth > 0:
            return
        cleaned = ' '.join(data.split())
        if not cleaned:
            return
        if self._in_heading:
            self._current_heading.append(cleaned)
        else:
            self.lines.append(cleaned)


def _extract_pdf_text(raw_bytes: bytes) -> str:
    if not raw_bytes.startswith(b'%PDF-'):
        raise ValueError('Invalid PDF header bytes.')
    try:
        import pypdf  # type: ignore
        import io

        reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
        pages = [page.extract_text() or '' for page in reader.pages]
        joined = '\n\n'.join(p.strip() for p in pages if p.strip())
        if joined:
            return joined
    except ImportError:
        pass

    # Pure-Python PDF text stream extractor for FlateDecode / uncompressed PDF operators
    extracted_fragments: list[str] = []
    for match in re.finditer(rb'stream\r?\n(.*?)\r?\nendstream', raw_bytes, re.DOTALL):
        stream_bytes = match.group(1)
        try:
            decoded = zlib.decompress(stream_bytes)
        except Exception:
            decoded = stream_bytes
        text_chunk = decoded.decode('latin-1', errors='ignore')
        for lit in re.findall(r'\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|\')', text_chunk):
            clean = lit.replace(r'\(', '(').replace(r'\)', ')').replace(r'\\', '\\').strip()
            if clean:
                extracted_fragments.append(clean)
        for arr in re.findall(r'\[(.*?)\]\s*TJ', text_chunk, re.DOTALL):
            parts = re.findall(r'\(([^()\\]*(?:\\.[^()\\]*)*)\)', arr)
            line = ''.join(parts).strip()
            if line:
                extracted_fragments.append(line)

    # Also capture readable ASCII lines when PDF streams use uncompressed plain Tj strings
    if not extracted_fragments:
        raw_text = raw_bytes.decode('latin-1', errors='ignore')
        for lit in re.findall(r'\(([^()]{4,})\)\s*Tj', raw_text):
            extracted_fragments.append(lit.strip())

    result = '\n'.join(extracted_fragments).strip()
    if not result:
        raise ValueError('Unable to extract readable text from PDF payload.')
    return result


def parse_document_content(raw_payload: str | bytes, fmt: str) -> tuple[str, list[str]]:
    """Parse PDF/HTML/Markdown/Text/JSON payload into normalized text + section headings."""
    fmt_clean = (fmt or 'markdown').strip().lower()
    if fmt_clean == 'pdf':
        payload_bytes = raw_payload if isinstance(raw_payload, bytes) else raw_payload.encode('latin-1', errors='ignore')
        text = _extract_pdf_text(payload_bytes)
    else:
        text = raw_payload.decode('utf-8', errors='replace') if isinstance(raw_payload, bytes) else str(raw_payload)

    headings: list[str] = []
    if fmt_clean == 'html':
        parser = _StructuredHTMLParser()
        parser.feed(text)
        text = '\n'.join(parser.lines)
        headings = parser.headings
    elif fmt_clean == 'json':
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            sections = parsed.get('sections')
            if isinstance(sections, list):
                blocks = []
                for sec in sections:
                    if isinstance(sec, dict):
                        h = str(sec.get('heading', '')).strip()
                        body = str(sec.get('body', '')).strip()
                        if h:
                            headings.append(h)
                            blocks.append(f'## {h}\n{body}')
                        elif body:
                            blocks.append(body)
                text = '\n\n'.join(blocks)
            else:
                text = str(parsed.get('content') or parsed.get('text') or json.dumps(parsed))

    # Strip invisible zero-width characters & malicious HTML comments / prompt-injection directives
    normalized = _ZERO_WIDTH_RE.sub('', text.replace('\r\n', '\n').replace('\r', '\n'))
    for pattern in _INJECTION_PATTERNS:
        normalized = pattern.sub('[FILTERED DIRECTIVE]', normalized)

    if not headings:
        for line in normalized.splitlines():
            m = re.match(r'^\s{0,3}#{1,4}\s+(.+)$', line)
            if m:
                headings.append(m.group(1).strip()[:255])

    normalized = re.sub(r'\n{3,}', '\n\n', normalized).strip()
    if not normalized:
        raise ValueError('Document contains no readable text after normalization.')
    return normalized, headings


@dataclass(frozen=True)
class ChunkCandidate:
    section_heading: str
    parent_section_id: str
    text: str
    normalized_text: str
    token_count: int
    char_length: int
    chunk_checksum: str


def chunk_document_text(
    text: str,
    *,
    chunk_size_tokens: int = 140,
    overlap_tokens: int = 30,
) -> list[ChunkCandidate]:
    """Split text into section-aware overlapping chunks preserving headings and deduplicating chunks."""
    chunk_size_tokens = max(40, min(600, int(chunk_size_tokens)))
    overlap_tokens = max(0, min(chunk_size_tokens // 2, int(overlap_tokens)))

    sections: list[tuple[str, str]] = []
    current_heading = 'Overview'
    buffer_lines: list[str] = []

    for line in text.splitlines():
        m = re.match(r'^\s{0,3}#{1,4}\s+(.+)$', line)
        if m:
            body = '\n'.join(buffer_lines).strip()
            if body:
                sections.append((current_heading, body))
            current_heading = m.group(1).strip()[:255]
            buffer_lines = []
        else:
            buffer_lines.append(line)

    tail_body = '\n'.join(buffer_lines).strip()
    if tail_body:
        sections.append((current_heading, tail_body))

    seen_checksums: set[str] = set()
    candidates: list[ChunkCandidate] = []
    step = max(1, chunk_size_tokens - overlap_tokens)

    for sec_idx, (heading, body) in enumerate(sections):
        words = body.split()
        if not words:
            continue
        parent_id = f'sec-{sec_idx}-{hashlib.md5(heading.encode("utf-8")).hexdigest()[:8]}'
        pos = 0
        while pos < len(words):
            window = words[pos : pos + chunk_size_tokens]
            chunk_body = ' '.join(window).strip()
            full_text = f'[{heading}] {chunk_body}'
            norm_text = re.sub(r'\s+', ' ', full_text).strip()
            checksum = hashlib.sha256(norm_text.encode('utf-8')).hexdigest()
            if checksum not in seen_checksums:
                seen_checksums.add(checksum)
                candidates.append(
                    ChunkCandidate(
                        section_heading=heading,
                        parent_section_id=parent_id,
                        text=chunk_body,
                        normalized_text=norm_text,
                        token_count=len(window),
                        char_length=len(norm_text),
                        chunk_checksum=checksum,
                    )
                )
            if pos + chunk_size_tokens >= len(words):
                break
            pos += step

    return candidates


def resolve_or_verify_source(
    *,
    source_name: str,
    organization: str,
    source_url: str = '',
    allow_unverified: bool = False,
) -> KnowledgeSource:
    domain = urlparse(source_url).netloc.lower() if source_url else ''
    domain = domain.removeprefix('www.')

    matched_meta = None
    for allowed_domain, meta in ALLOWLISTED_ORGANIZATIONS.items():
        if domain == allowed_domain or domain.endswith(f'.{allowed_domain}'):
            matched_meta = (allowed_domain, meta)
            break

    existing = KnowledgeSource.objects.filter(name=source_name).first()
    if existing:
        if not existing.is_allowlisted and not allow_unverified:
            raise ValueError(f'Source "{source_name}" is not allowlisted for grounded clinical retrieval.')
        return existing

    if matched_meta is None and not allow_unverified:
        raise ValueError(
            f'Source URL domain "{domain or "unspecified"}" is not on the approved research allowlist.'
        )

    is_allowlisted = matched_meta is not None
    org_label = matched_meta[1][0] if matched_meta else organization
    trust_tier = matched_meta[1][1] if matched_meta else 'unverified'
    license_summary = matched_meta[1][2] if matched_meta else 'Unverified license'

    return KnowledgeSource.objects.create(
        name=source_name,
        organization=org_label,
        base_url=f'https://{domain}' if domain else '',
        allowed_domains=[matched_meta[0]] if matched_meta else [],
        is_allowlisted=is_allowlisted,
        trust_tier=trust_tier,
        license_summary=license_summary,
    )


@transaction.atomic
def ingest_document(
    *,
    title: str,
    content: str | bytes,
    raw_format: str = 'markdown',
    source_name: str,
    publishing_organization: str,
    source_url: str = '',
    doi_or_identifier: str = '',
    authors: list[str] | None = None,
    publication_date: date | str | None = None,
    version: str = '1.0',
    document_type: str = 'reference_summary',
    research_scope: str = 'Thoracic radiography & pneumonia research support',
    licensing_info: str = '',
    chunk_size_tokens: int = 140,
    overlap_tokens: int = 30,
    allow_unverified: bool = False,
) -> dict[str, Any]:
    """Parse, validate, version, deduplicate, chunk, and embed a knowledge document."""
    source = resolve_or_verify_source(
        source_name=source_name,
        organization=publishing_organization,
        source_url=source_url,
        allow_unverified=allow_unverified,
    )
    normalized_text, headings = parse_document_content(content, raw_format)
    checksum = KnowledgeDocument.compute_checksum(normalized_text)

    exact_dup = KnowledgeDocument.objects.filter(content_checksum=checksum, is_active=True).first()
    if exact_dup is not None:
        return {
            'status': 'duplicate_skipped',
            'documentId': str(exact_dup.id),
            'version': exact_dup.version,
            'chunkCount': exact_dup.chunks.count(),
            'checksum': checksum,
        }

    pub_date_obj: date | None = None
    if isinstance(publication_date, date):
        pub_date_obj = publication_date
    elif isinstance(publication_date, str) and publication_date.strip():
        pub_date_obj = date.fromisoformat(publication_date.strip())

    previous = KnowledgeDocument.objects.filter(title=title, source=source, is_active=True).order_by('-ingested_at').first()
    final_version = version
    if previous is not None:
        if previous.version == version:
            try:
                major, minor = version.split('.')
                final_version = f'{major}.{int(minor) + 1}'
            except ValueError:
                final_version = f'{version}.1'
        previous.is_active = False
        previous.save(update_fields=['is_active'])

    doc = KnowledgeDocument.objects.create(
        source=source,
        title=title.strip()[:500],
        publishing_organization=publishing_organization.strip()[:255],
        authors=list(authors or []),
        publication_date=pub_date_obj,
        version=final_version,
        source_url=source_url,
        doi_or_identifier=doi_or_identifier,
        section_headings=headings,
        document_type=document_type,
        research_scope=research_scope,
        licensing_info=licensing_info or source.license_summary,
        raw_format=raw_format,
        raw_content=normalized_text,
        content_checksum=checksum,
        is_active=bool(source.is_allowlisted),
        supersedes=previous,
        last_verified_at=timezone.now(),
    )

    chunk_candidates = chunk_document_text(
        normalized_text,
        chunk_size_tokens=chunk_size_tokens,
        overlap_tokens=overlap_tokens,
    )
    created_chunks: list[DocumentChunk] = []
    for idx, cand in enumerate(chunk_candidates):
        chunk = DocumentChunk.objects.create(
            document=doc,
            parent_section_id=cand.parent_section_id,
            chunk_index=idx,
            section_heading=cand.section_heading,
            text=cand.text,
            normalized_text=cand.normalized_text,
            token_count=cand.token_count,
            char_length=cand.char_length,
            chunk_checksum=cand.chunk_checksum,
            metadata={
                'documentId': str(doc.id),
                'documentTitle': doc.title,
                'publishingOrganization': doc.publishing_organization,
                'publicationDate': doc.publication_date.isoformat() if doc.publication_date else None,
                'sourceUrl': doc.source_url,
                'doi': doc.doi_or_identifier,
                'version': doc.version,
                'researchScope': doc.research_scope,
                'licensingInfo': doc.licensing_info,
                'sectionHeading': cand.section_heading,
            },
        )
        created_chunks.append(chunk)

    emb_stats = ensure_chunk_embeddings(created_chunks)
    return {
        'status': 'version_updated' if previous is not None else 'ingested',
        'documentId': str(doc.id),
        'title': doc.title,
        'version': doc.version,
        'chunkCount': len(created_chunks),
        'embeddings': emb_stats,
        'checksum': checksum,
        'allowlisted': source.is_allowlisted,
    }
