import hashlib
import json
import uuid

from django.conf import settings
from django.db import models, transaction
from django.utils import timezone


class Analysis(models.Model):
    STATUS_CHOICES = [
        ('complete', 'Complete'),
        ('quality_failed', 'Quality failed'),
        ('needs_review', 'Needs review'),
        ('indeterminate', 'Indeterminate'),
        ('finalized', 'Finalized'),
        ('unavailable', 'Unavailable'),
        ('error', 'Error'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='analyses')
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    image_sha256 = models.CharField(max_length=64)
    image_metadata = models.JSONField(default=dict)
    model_name = models.CharField(max_length=255, blank=True)
    model_version = models.CharField(max_length=255, blank=True)
    assistance_context = models.JSONField(default=dict)
    quality_result = models.JSONField(default=dict)
    model_output = models.JSONField(default=dict)
    status = models.CharField(max_length=32, choices=STATUS_CHOICES, default='unavailable')
    status_reason = models.CharField(max_length=255, blank=True)
    is_demo = models.BooleanField(default=False)
    human_review_status = models.CharField(max_length=32, default='unreviewed')
    final_decision = models.JSONField(null=True, blank=True)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='assigned_analyses',
        null=True,
        blank=True,
    )
    assigned_department = models.CharField(max_length=128, blank=True)
    priority = models.CharField(max_length=16, choices=(
        ('routine', 'Routine'),
        ('urgent', 'Urgent'),
        ('stat', 'Stat'),
    ), default='routine')
    due_at = models.DateTimeField(null=True, blank=True)
    assignment_status = models.CharField(max_length=24, choices=(
        ('unassigned', 'Unassigned'),
        ('assigned', 'Assigned'),
        ('in_progress', 'In progress'),
        ('completed', 'Completed'),
    ), default='unassigned')
    review_rationale = models.TextField(blank=True)
    review_agreement = models.CharField(max_length=24, choices=(
        ('not_recorded', 'Not recorded'),
        ('agree', 'Agree'),
        ('disagree', 'Disagree'),
        ('uncertain', 'Uncertain'),
    ), default='not_recorded')
    correction_reason = models.TextField(blank=True)
    follow_up_required = models.BooleanField(null=True, blank=True)

    class Meta:
        ordering = ('-created_at',)
        indexes = [
            models.Index(fields=('user', '-created_at')),
            models.Index(fields=('image_sha256',)),
        ]


class EvaluationCase(models.Model):
    """De-identified case container for a pre-registered human/AI study."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    case_identifier = models.CharField(max_length=128)
    protocol_version = models.CharField(max_length=64)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='evaluation_cases')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('created_by', 'case_identifier', 'protocol_version'), name='unique_eval_case_protocol'),
        ]


class EvaluationDecision(models.Model):
    ARM_CHOICES = (
        ('human_only', 'Human only'),
        ('ai_only', 'AI only'),
        ('clinician_ai', 'Clinician AI'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    case = models.ForeignKey(EvaluationCase, on_delete=models.PROTECT, related_name='decisions')
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    arm = models.CharField(max_length=32, choices=ARM_CHOICES)
    decision = models.JSONField()
    time_to_decision_ms = models.PositiveIntegerField(null=True, blank=True)
    certainty = models.FloatField(null=True, blank=True)
    disagreement_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('created_at',)


class AnalysisEvent(models.Model):
    EVENT_TYPES = [
        ('analysis_created', 'Analysis created'),
        ('quality_warning', 'Quality warning'),
        ('quality_override', 'Quality warning overridden'),
        ('question', 'Question'),
        ('accept', 'Accept'),
        ('reject', 'Reject'),
        ('correct', 'Correct'),
        ('finalize', 'Finalize'),
        ('assignment_updated', 'Assignment updated'),
        ('review_notes_updated', 'Review notes updated'),
        ('analysis_error', 'Analysis error'),
        ('context_mode_switched', 'Context mode switched'),
        ('rag_evidence_retrieved', 'RAG evidence retrieved'),
        ('explanation_generated', 'Structured explanation generated'),
        ('guardrail_checked', 'Guardrail verification recorded'),
        ('copilot_query', 'Case copilot interaction'),
        ('disagreement_recorded', 'Doctor-AI disagreement recorded'),
        ('additional_review_requested', 'Additional review requested'),
        ('review_state_changed', 'Review state transitioned'),
        ('mcp_tool_invoked', 'Restricted MCP tool invoked'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(Analysis, on_delete=models.PROTECT, related_name='events')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    event_type = models.CharField(max_length=32, choices=EVENT_TYPES)
    payload = models.JSONField(default=dict)
    request_id = models.CharField(max_length=128, blank=True)
    sequence = models.PositiveIntegerField(default=0)
    previous_hash = models.CharField(max_length=64, blank=True)
    event_hash = models.CharField(max_length=64, unique=True, null=True, blank=True)
    hash_timestamp = models.DateTimeField(default=timezone.now, editable=False, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('sequence', 'created_at', 'id')
        indexes = [
            models.Index(fields=('analysis', 'created_at')),
            models.Index(fields=('analysis', 'sequence')),
        ]

    @staticmethod
    def _canonical_payload(event):
        data = {
            'analysis': str(event.analysis_id),
            'event': event.event_type,
            'payload': event.payload,
            'request': event.request_id,
            'user': str(event.user_id),
            'previous': event.previous_hash,
            'timestamp': event.hash_timestamp.isoformat() if event.hash_timestamp else None,
        }
        if event.sequence:
            data['sequence'] = event.sequence
        return json.dumps(data, sort_keys=True, separators=(',', ':'))

    @classmethod
    def verify_chain(cls, analysis_id):
        """Verify hash-chain links; legacy rows without hash timestamps are unverified."""
        previous_hash = ''
        legacy_events = 0
        event_count = 0
        for event in cls.objects.filter(analysis_id=analysis_id).order_by('sequence', 'created_at', 'id'):
            event_count += 1
            if event.hash_timestamp is None:
                legacy_events += 1
                previous_hash = event.event_hash or previous_hash
                continue
            if event.previous_hash != previous_hash:
                return {'valid': False, 'legacyEvents': legacy_events, 'eventCount': event_count}
            expected = hashlib.sha256(cls._canonical_payload(event).encode('utf-8')).hexdigest()
            if event.event_hash != expected:
                return {'valid': False, 'legacyEvents': legacy_events, 'eventCount': event_count}
            previous_hash = event.event_hash
        return {'valid': True, 'legacyEvents': legacy_events, 'eventCount': event_count}

    def save(self, *args, **kwargs):
        if self.pk and not self._state.adding:
            raise ValueError('Analysis events are append-only.')
        # Serialize event creation per analysis so concurrent writers cannot
        # select the same predecessor in the hash chain.
        with transaction.atomic():
            Analysis.objects.select_for_update().get(pk=self.analysis_id)
            previous = (
                AnalysisEvent.objects
                .filter(analysis_id=self.analysis_id)
                .order_by('-sequence', '-created_at', '-id')
                .first()
            )
            self.sequence = (previous.sequence + 1) if previous else 1
            self.previous_hash = previous.event_hash if previous else ''
            self.hash_timestamp = timezone.now()
            self.event_hash = hashlib.sha256(self._canonical_payload(self).encode('utf-8')).hexdigest()
            return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError('Analysis events are append-only.')


class CaseCopilotTurn(models.Model):
    """Case-scoped clinician copilot turn preserving citations and guardrail verdicts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(Analysis, on_delete=models.CASCADE, related_name='copilot_turns')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    turn_index = models.PositiveIntegerField(default=1)
    question = models.TextField()
    answer_payload = models.JSONField(default=dict)
    guardrail_state = models.CharField(max_length=64, default='passed')
    evidence_ids = models.JSONField(default=list)
    conversation_summary = models.TextField(blank=True)
    latency_ms = models.FloatField(default=0.0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('turn_index', 'created_at')
        indexes = [
            models.Index(fields=('analysis', 'turn_index')),
        ]


class DisagreementRecord(models.Model):
    """Versioned Doctor-AI disagreement record isolating clinician observations from raw AI output."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(Analysis, on_delete=models.PROTECT, related_name='disagreement_records')
    clinician = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=1)
    original_model_snapshot = models.JSONField(default=dict)
    clinician_assessment = models.CharField(max_length=255)
    clinician_observation = models.TextField()
    disagreement_reasons = models.JSONField(default=list)
    supporting_evidence_ids = models.JSONField(default=list)
    escalated_for_review = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('version', 'created_at')
        indexes = [
            models.Index(fields=('analysis', 'version')),
        ]


class CuratedFeedbackRecord(models.Model):
    """Separately governed de-identified feedback record (never triggers automatic retraining)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(Analysis, on_delete=models.PROTECT, related_name='curated_feedback')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    review_state = models.CharField(max_length=64)
    image_sha256 = models.CharField(max_length=64)
    original_model_score = models.FloatField(null=True, blank=True)
    clinician_label = models.CharField(max_length=255)
    clinician_rationale = models.TextField(blank=True)
    uncertainty_level = models.CharField(max_length=32, blank=True)
    is_approved_for_research = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at',)

