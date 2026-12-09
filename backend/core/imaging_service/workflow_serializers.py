from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import Analysis


User = get_user_model()


class WorkflowActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=('assign', 'review_notes'))
    assigned_to = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(is_active=True),
        required=False,
        allow_null=True,
    )
    assigned_to_username = serializers.CharField(required=False, allow_blank=True, max_length=150, write_only=True)
    assigned_department = serializers.CharField(required=False, allow_blank=True, max_length=128)
    priority = serializers.ChoiceField(
        choices=('routine', 'urgent', 'stat'),
        required=False,
    )
    due_at = serializers.DateTimeField(required=False, allow_null=True)
    assignment_status = serializers.ChoiceField(
        choices=('unassigned', 'assigned', 'in_progress', 'completed'),
        required=False,
    )
    review_rationale = serializers.CharField(required=False, allow_blank=True, max_length=4000)
    review_agreement = serializers.ChoiceField(
        choices=('not_recorded', 'agree', 'disagree', 'uncertain'),
        required=False,
    )
    correction_reason = serializers.CharField(required=False, allow_blank=True, max_length=4000)
    follow_up_required = serializers.BooleanField(required=False, allow_null=True)

    def validate(self, attrs):
        if 'assigned_to_username' in attrs:
            username = attrs.pop('assigned_to_username').strip()
            if not username:
                attrs['assigned_to'] = None
            else:
                try:
                    attrs['assigned_to'] = User.objects.get(username=username, is_active=True)
                except User.DoesNotExist:
                    raise serializers.ValidationError({'assigned_to_username': 'No active clinician has this username.'})
        if attrs['action'] == 'assign':
            assignment_fields = {
                'assigned_to',
                'assigned_department',
                'priority',
                'due_at',
                'assignment_status',
            }
            if not assignment_fields.intersection(attrs):
                raise serializers.ValidationError('An assignment field is required.')
            assigned_to = attrs.get('assigned_to', serializers.empty)
            assignment_status = attrs.get('assignment_status')
            if assigned_to is None and assignment_status in {'assigned', 'in_progress'}:
                raise serializers.ValidationError({'assignment_status': 'A user is required for assigned or in-progress work.'})
        elif not any(
            field in attrs
            for field in ('review_rationale', 'review_agreement', 'correction_reason', 'follow_up_required')
        ):
            raise serializers.ValidationError('A structured review note field is required.')
        return attrs


class ReviewQueueItemSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source='user.username', read_only=True)
    assigned_to_username = serializers.CharField(source='assigned_to.username', read_only=True, allow_null=True)
    quality_status = serializers.SerializerMethodField()
    clinical_setting = serializers.SerializerMethodField()
    urgency = serializers.SerializerMethodField()
    timeline = serializers.SerializerMethodField()

    class Meta:
        model = Analysis
        fields = (
            'id',
            'created_at',
            'completed_at',
            'status',
            'status_reason',
            'is_demo',
            'human_review_status',
            'owner_username',
            'assigned_to_username',
            'assigned_department',
            'priority',
            'due_at',
            'assignment_status',
            'review_rationale',
            'review_agreement',
            'correction_reason',
            'follow_up_required',
            'model_name',
            'model_version',
            'quality_status',
            'clinical_setting',
            'urgency',
            'event_count',
            'timeline',
        )

    event_count = serializers.SerializerMethodField()

    def get_event_count(self, obj):
        return obj.events.count()

    def get_quality_status(self, obj):
        return obj.quality_result.get('status', 'not_evaluated') if isinstance(obj.quality_result, dict) else 'not_evaluated'

    def get_clinical_setting(self, obj):
        return obj.assistance_context.get('clinicalSetting') if isinstance(obj.assistance_context, dict) else None

    def get_urgency(self, obj):
        return obj.assistance_context.get('urgency') if isinstance(obj.assistance_context, dict) else None

    def get_timeline(self, obj):
        return [
            {
                'eventType': event.event_type,
                'createdAt': event.created_at,
            }
            for event in obj.events.all()[:50]
        ]
