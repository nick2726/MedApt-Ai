from rest_framework import serializers

from .models import Analysis, AnalysisEvent, EvaluationCase, EvaluationDecision


class AnalysisEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnalysisEvent
        fields = ('id', 'event_type', 'payload', 'request_id', 'previous_hash', 'event_hash', 'hash_timestamp', 'created_at', 'user')
        read_only_fields = fields


class AnalysisSerializer(serializers.ModelSerializer):
    events = AnalysisEventSerializer(many=True, read_only=True)
    event_count = serializers.SerializerMethodField()

    class Meta:
        model = Analysis
        fields = (
            'id', 'created_at', 'completed_at', 'image_sha256', 'image_metadata',
            'model_name', 'model_version', 'assistance_context', 'quality_result',
            'model_output', 'status', 'status_reason', 'is_demo', 'human_review_status',
            'final_decision', 'event_count', 'events',
        )
        read_only_fields = fields

    def get_event_count(self, obj):
        return obj.events.count()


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
        choices=('quality_override', 'question', 'accept', 'reject', 'correct', 'finalize')
    )
    reason = serializers.CharField(required=False, allow_blank=False, max_length=2000)
    corrected_finding = serializers.JSONField(required=False)
    final_decision = serializers.JSONField(required=False)

    def validate(self, attrs):
        action = attrs['action']
        if action in ('quality_override', 'reject', 'correct', 'question') and not attrs.get('reason'):
            raise serializers.ValidationError({'reason': 'A reason is required for this action.'})
        if action == 'correct' and 'corrected_finding' not in attrs:
            raise serializers.ValidationError({'corrected_finding': 'A corrected finding is required.'})
        if action == 'finalize' and 'final_decision' not in attrs:
            raise serializers.ValidationError({'final_decision': 'A final clinical decision is required.'})
        return attrs
