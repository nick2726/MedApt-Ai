import hashlib
import uuid
from datetime import date

from django.db import models
from django.utils import timezone


class KnowledgeSource(models.Model):
    """Allowlisted or unverified publishing source for medical literature."""

    TRUST_TIERS = (
        ('authoritative_guideline', 'Authoritative clinical/public-health guideline body'),
        ('peer_reviewed_research', 'Peer-reviewed open-access research'),
        ('institutional_protocol', 'Approved institutional research document'),
        ('unverified', 'Unverified source (blocked from clinical grounding)'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255, unique=True)
    organization = models.CharField(max_length=255)
    base_url = models.URLField(max_length=500, blank=True)
    allowed_domains = models.JSONField(default=list)
    is_allowlisted = models.BooleanField(default=False)
    trust_tier = models.CharField(max_length=32, choices=TRUST_TIERS, default='unverified')
    license_summary = models.CharField(max_length=255, blank=True)
    freshness_max_days = models.PositiveIntegerField(default=730)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('organization', 'name')

    def __str__(self):
        return f'{self.organization} — {self.name}'


class KnowledgeDocument(models.Model):
    """Versioned ingested document with provenance, licensing, and checksums."""

    FORMAT_CHOICES = (
        ('markdown', 'Markdown'),
        ('html', 'HTML'),
        ('text', 'Plain text'),
        ('pdf', 'PDF'),
        ('json', 'Structured metadata'),
    )
    DOC_TYPES = (
        ('guideline', 'Clinical / Public Health Guideline'),
        ('open_access_research', 'Open-Access Research Paper'),
        ('institutional_note', 'Institutional Research Protocol'),
        ('reference_summary', 'Indexed Authoritative Reference Summary'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    source = models.ForeignKey(KnowledgeSource, on_delete=models.PROTECT, related_name='documents')
    title = models.CharField(max_length=500)
    publishing_organization = models.CharField(max_length=255)
    authors = models.JSONField(default=list)
    publication_date = models.DateField(null=True, blank=True)
    version = models.CharField(max_length=64, default='1.0')
    source_url = models.URLField(max_length=500, blank=True)
    doi_or_identifier = models.CharField(max_length=255, blank=True)
    section_headings = models.JSONField(default=list)
    document_type = models.CharField(max_length=32, choices=DOC_TYPES, default='reference_summary')
    research_scope = models.CharField(max_length=255, default='Thoracic radiography & pneumonia research support')
    licensing_info = models.CharField(max_length=255, default='Verify upstream license before redistribution')
    raw_format = models.CharField(max_length=16, choices=FORMAT_CHOICES, default='markdown')
    raw_content = models.TextField()
    content_checksum = models.CharField(max_length=64, db_index=True)
    is_active = models.BooleanField(default=True)
    is_deprecated = models.BooleanField(default=False)
    supersedes = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='superseded_by')
    ingested_at = models.DateTimeField(auto_now_add=True)
    last_verified_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ('-ingested_at',)
        indexes = [
            models.Index(fields=('title', 'version')),
            models.Index(fields=('is_active', 'is_deprecated')),
        ]

    @property
    def is_stale(self) -> bool:
        if not self.publication_date:
            return False
        age_days = (date.today() - self.publication_date).days
        return age_days > self.source.freshness_max_days

    @property
    def is_allowlisted_active(self) -> bool:
        return bool(self.is_active and not self.is_deprecated and self.source.is_allowlisted)

    @staticmethod
    def compute_checksum(content: str) -> str:
        return hashlib.sha256(content.strip().encode('utf-8')).hexdigest()


class DocumentChunk(models.Model):
    """Section-aware overlapping chunk preserving parent document structure."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document = models.ForeignKey(KnowledgeDocument, on_delete=models.CASCADE, related_name='chunks')
    parent_section_id = models.CharField(max_length=128, blank=True)
    chunk_index = models.PositiveIntegerField(default=0)
    section_heading = models.CharField(max_length=255, blank=True)
    text = models.TextField()
    normalized_text = models.TextField()
    token_count = models.PositiveIntegerField(default=0)
    char_length = models.PositiveIntegerField(default=0)
    chunk_checksum = models.CharField(max_length=64, db_index=True)
    metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('document', 'chunk_index')
        indexes = [
            models.Index(fields=('document', 'chunk_index')),
        ]


class ChunkEmbedding(models.Model):
    """Cached normalized dense vector for a DocumentChunk keyed by model + content checksum."""

    chunk = models.OneToOneField(DocumentChunk, on_delete=models.CASCADE, related_name='embedding')
    embedding_model = models.CharField(max_length=128)
    embedding_version = models.CharField(max_length=64)
    dimension = models.PositiveIntegerField()
    vector_json = models.JSONField(default=list)
    content_checksum = models.CharField(max_length=64)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=('embedding_model', 'embedding_version')),
        ]
