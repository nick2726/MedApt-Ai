import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class ResearchExperiment(models.Model):
    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('active', 'Active'),
        ('completed', 'Completed'),
        ('archived', 'Archived'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    protocol_version = models.CharField(max_length=64, default='phase5-v1.0')
    dataset_version = models.CharField(max_length=128, default='unlabelled-local-v1')
    model_version = models.CharField(max_length=128, default='bundled-pneumonia-cnn-v1')
    context_policy_version = models.CharField(max_length=64, default='policy-v3.0-deterministic')
    rag_config = models.JSONField(default=dict)
    random_seed = models.IntegerField(default=42)
    conditions_enabled = models.JSONField(
        default=list,
        help_text='Enabled condition arms (human_only, ai_only, static_ai, adaptive_ai, adaptive_no_rag)',
    )
    counterbalanced = models.BooleanField(default=True)
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default='active')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='research_experiments')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at',)


class ResearchStudyCase(models.Model):
    REFERENCE_LABELS = (
        ('positive', 'Positive'),
        ('negative', 'Negative'),
        ('indeterminate', 'Indeterminate'),
        ('unlabelled', 'Unlabelled'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    experiment = models.ForeignKey(ResearchExperiment, on_delete=models.CASCADE, related_name='study_cases')
    case_identifier = models.CharField(max_length=128)
    analysis = models.ForeignKey(
        'imaging_service.Analysis',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='research_cases',
    )
    image_asset_key = models.CharField(max_length=255, blank=True)
    clinical_summary = models.TextField(blank=True)
    vitals_snapshot = models.JSONField(default=dict)
    # Reference labels are blinded from participant endpoints and exposed only in aggregate or authorized review.
    reference_label = models.CharField(max_length=24, choices=REFERENCE_LABELS, default='unlabelled')
    difficulty_tag = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('case_identifier',)
        constraints = [
            models.UniqueConstraint(fields=('experiment', 'case_identifier'), name='unique_research_case_per_exp'),
        ]


class ExperimentParticipant(models.Model):
    QUALIFICATION_CHOICES = (
        ('clinician', 'Qualified Clinician'),
        ('radiologist', 'Radiologist'),
        ('medical_trainee', 'Medical Trainee'),
        ('usability_simulation', 'Usability / Simulation Participant (Non-Clinician)'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    experiment = models.ForeignKey(ResearchExperiment, on_delete=models.CASCADE, related_name='participants')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='experiment_participations',
    )
    pseudonymous_id = models.CharField(max_length=64)
    qualification = models.CharField(max_length=32, choices=QUALIFICATION_CHOICES, default='usability_simulation')
    consent_recorded = models.BooleanField(default=False)
    consent_timestamp = models.DateTimeField(null=True, blank=True)
    assigned_condition_order = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('experiment', 'pseudonymous_id'), name='unique_participant_pseudonym'),
        ]


class ConditionSession(models.Model):
    CONDITION_CHOICES = (
        ('human_only', 'Condition A: Human Only'),
        ('ai_only', 'Condition B: AI Only'),
        ('static_ai', 'Condition C: Static AI + Human'),
        ('adaptive_ai', 'Condition D: Adaptive AI + Human'),
        ('adaptive_no_rag', 'Condition D-Ablation: Adaptive AI (No RAG)'),
    )
    STATUS_CHOICES = (
        ('assigned', 'Assigned'),
        ('in_progress', 'In Progress'),
        ('completed', 'Completed'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    experiment = models.ForeignKey(ResearchExperiment, on_delete=models.CASCADE, related_name='sessions')
    participant = models.ForeignKey(
        ExperimentParticipant,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='sessions',
    )
    study_case = models.ForeignKey(ResearchStudyCase, on_delete=models.CASCADE, related_name='sessions')
    condition = models.CharField(max_length=32, choices=CONDITION_CHOICES)
    sequence_index = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default='assigned')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    first_decision_ms = models.PositiveIntegerField(null=True, blank=True)
    evidence_inspection_ms = models.PositiveIntegerField(default=0)
    total_review_ms = models.PositiveIntegerField(null=True, blank=True)
    interaction_count = models.PositiveIntegerField(default=0)
    usability_feedback = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('sequence_index', 'created_at')
        constraints = [
            models.UniqueConstraint(
                fields=('participant', 'study_case', 'condition'),
                name='unique_participant_case_condition',
            ),
        ]


class ConditionObservation(models.Model):
    FINDING_CHOICES = (
        ('positive', 'Positive'),
        ('negative', 'Negative'),
        ('indeterminate', 'Indeterminate'),
    )
    ACTION_CHOICES = (
        ('independent', 'Independent Human Decision'),
        ('accept', 'Accept AI Suggestion'),
        ('override_reject', 'Override / Reject AI Suggestion'),
        ('correct', 'Correct AI Finding'),
        ('abstain_escalate', 'Abstain / Escalate'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(ConditionSession, on_delete=models.CASCADE, related_name='observations')
    submitted_finding = models.CharField(max_length=24, choices=FINDING_CHOICES)
    confidence = models.FloatField(default=0.5)
    decision_action = models.CharField(max_length=32, choices=ACTION_CHOICES, default='independent')
    disagreement_reason = models.TextField(blank=True)
    review_limitations = models.TextField(blank=True)
    ai_snapshot = models.JSONField(default=dict)
    telemetry_payload = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('created_at',)


class ExperimentAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    experiment = models.ForeignKey(ResearchExperiment, on_delete=models.CASCADE, related_name='audit_events')
    session = models.ForeignKey(ConditionSession, on_delete=models.SET_NULL, null=True, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    event_type = models.CharField(max_length=64)
    details = models.JSONField(default=dict)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ('created_at',)


class BenchmarkRun(models.Model):
    RUN_TYPES = (
        ('model', 'Model Evaluation'),
        ('rag', 'RAG Ablation Benchmark'),
        ('adaptive', 'Adaptive Intelligence Benchmark'),
        ('safety', 'Responsible AI Safety Benchmark'),
        ('performance', 'System Performance & Cost Benchmark'),
        ('combined', 'Full Phase 5 Suite'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    run_type = models.CharField(max_length=32, choices=RUN_TYPES)
    experiment = models.ForeignKey(ResearchExperiment, on_delete=models.SET_NULL, null=True, blank=True)
    dataset_version = models.CharField(max_length=128, default='curated-v1')
    model_version = models.CharField(max_length=128, default='bundled-pneumonia-cnn-v1')
    policy_version = models.CharField(max_length=64, default='policy-v3.0-deterministic')
    embedding_version = models.CharField(max_length=64, default='local-tfidf-hash-v1')
    rag_config = models.JSONField(default=dict)
    prompt_version = models.CharField(max_length=64, default='copilot-grounded-v3')
    guardrail_version = models.CharField(max_length=64, default='guardrail-v3.0')
    seed = models.IntegerField(default=42)
    software_env = models.JSONField(default=dict)
    hardware_info = models.JSONField(default=dict)
    metrics_payload = models.JSONField(default=dict)
    artifacts_paths = models.JSONField(default=list)
    is_synthetic_simulation = models.BooleanField(default=False)
    executed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ('-created_at',)
