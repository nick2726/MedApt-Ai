from django.contrib import admin

from .models import Analysis, AnalysisEvent, EvaluationCase, EvaluationDecision


@admin.register(Analysis)
class AnalysisAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'status', 'human_review_status', 'model_version', 'created_at')
    list_filter = ('status', 'human_review_status', 'is_demo')
    search_fields = ('id', 'user__username', 'image_sha256')
    readonly_fields = tuple(field.name for field in Analysis._meta.fields)


@admin.register(AnalysisEvent)
class AnalysisEventAdmin(admin.ModelAdmin):
    list_display = ('id', 'analysis', 'user', 'event_type', 'created_at')
    list_filter = ('event_type',)
    search_fields = ('analysis__id', 'user__username', 'request_id')
    readonly_fields = tuple(field.name for field in AnalysisEvent._meta.fields)


@admin.register(EvaluationCase)
class EvaluationCaseAdmin(admin.ModelAdmin):
    list_display = ('id', 'case_identifier', 'protocol_version', 'created_by', 'created_at')
    search_fields = ('case_identifier', 'protocol_version', 'created_by__username')
    readonly_fields = tuple(field.name for field in EvaluationCase._meta.fields)


@admin.register(EvaluationDecision)
class EvaluationDecisionAdmin(admin.ModelAdmin):
    list_display = ('id', 'case', 'reviewer', 'arm', 'created_at')
    list_filter = ('arm',)
    search_fields = ('case__case_identifier', 'reviewer__username')
    readonly_fields = tuple(field.name for field in EvaluationDecision._meta.fields)
