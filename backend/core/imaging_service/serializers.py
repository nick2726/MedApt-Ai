from rest_framework import serializers

from .models import Analysis, AnalysisEvent, DisagreementRecord, EvaluationCase, EvaluationDecision


class AnalysisEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnalysisEvent
        fields = ('id', 'event_type', 'payload', 'request_id', 'previous_hash', 'event_hash', 'hash_timestamp', 'created_at', 'user')
        read_only_fields = fields


class AnalysisSerializer(serializers.ModelSerializer):
    events = AnalysisEventSerializer(many=True, read_only=True)
    event_count = serializers.SerializerMethodField()
    assigned_to_username = serializers.CharField(source='assigned_to.username', read_only=True, allow_null=True)
    owner_username = serializers.CharField(source='user.username', read_only=True)
    quality_status = serializers.SerializerMethodField()
    clinical_setting = serializers.SerializerMethodField()
    urgency = serializers.SerializerMethodField()

    class Meta:
        model = Analysis
        fields = (
            'id', 'created_at', 'completed_at', 'image_sha256', 'image_metadata',
            'model_name', 'model_version', 'assistance_context', 'quality_result',
            'model_output', 'status', 'status_reason', 'is_demo', 'human_review_status',
            'final_decision', 'event_count', 'events', 'assigned_to', 'assigned_to_username',
            'owner_username', 'assigned_department', 'priority', 'due_at', 'assignment_status',
            'review_rationale', 'review_agreement', 'correction_reason', 'follow_up_required',
            'quality_status', 'clinical_setting', 'urgency',
        )
        read_only_fields = fields

    def get_event_count(self, obj):
        return obj.events.count()

    def get_quality_status(self, obj):
        return obj.quality_result.get('status', 'not_evaluated') if isinstance(obj.quality_result, dict) else 'not_evaluated'

    def get_clinical_setting(self, obj):
        return obj.assistance_context.get('clinicalSetting') if isinstance(obj.assistance_context, dict) else None

    def get_urgency(self, obj):
        return obj.assistance_context.get('urgency') if isinstance(obj.assistance_context, dict) else None


class EvaluationCaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = EvaluationCase
        fields = ('id', 'case_identifier', 'protocol_version', 'created_at')
        read_only_fields = ('id', 'created_at')


class EvaluationDecisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = EvaluationDecision
        fields = (
            'id', 'case', 'arm', 'decision', 'time_to_decision_ms',
            'certainty', 'disagreement_reason', 'created_at',
        )
        read_only_fields = ('id', 'created_at', 'case')

    def validate_certainty(self, value):
        if value is not None and not 0 <= value <= 1:
            raise serializers.ValidationError('certainty must be between 0 and 1')
        return value


class ClinicianActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=(
            'quality_override',
            'question',
            'accept',
            'reject',
            'correct',
            'finalize',
            'start_review',
            'request_additional_review',
            'mark_reviewed',
        )
    )
    reason = serializers.CharField(required=False, allow_blank=False, max_length=2000)
    corrected_finding = serializers.JSONField(required=False)
    final_decision = serializers.JSONField(required=False)

    def validate(self, attrs):
        action = attrs['action']
        if action in ('quality_override', 'reject', 'correct', 'question', 'request_additional_review') and not attrs.get('reason'):
            raise serializers.ValidationError({'reason': 'A reason is required for this action.'})
        if action == 'correct' and 'corrected_finding' not in attrs:
            raise serializers.ValidationError({'corrected_finding': 'A corrected finding is required.'})
        if action == 'finalize' and 'final_decision' not in attrs:
            raise serializers.ValidationError({'final_decision': 'A final clinical decision is required.'})
        return attrs


class DisagreementRecordSerializer(serializers.ModelSerializer):
    clinician_username = serializers.CharField(source='clinician.username', read_only=True)

    class Meta:
        model = DisagreementRecord
        fields = (
            'id', 'analysis', 'clinician_username', 'version',
            'original_model_snapshot', 'clinician_assessment', 'clinician_observation',
            'disagreement_reasons', 'supporting_evidence_ids', 'escalated_for_review',
            'created_at',
        )
        read_only_fields = fields
