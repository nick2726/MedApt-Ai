from django.urls import path
from . import evaluation_views, integration_views, phase3_views, views

urlpatterns = [
    path('integrations/status', integration_views.integration_status, name='integration_status'),
    path('upload-scan', views.upload_scan, name='upload_scan'),
    path('symptoms/transcribe', views.transcribe_symptoms, name='transcribe_symptoms'),
    path('diagnosis/multimodal', views.multimodal_diagnosis, name='multimodal_diagnosis'),
    path('analyses/<uuid:analysis_id>', views.analysis_detail, name='analysis_detail'),
    path('analyses/<uuid:analysis_id>/audit-verify', views.analysis_audit_verify, name='analysis_audit_verify'),
    path('analyses/<uuid:analysis_id>/actions', views.analysis_action, name='analysis_action'),
    path('analyses/<uuid:analysis_id>/adapt-mode', phase3_views.adapt_analysis_mode, name='adapt_analysis_mode'),
    path('analyses/<uuid:analysis_id>/copilot', phase3_views.case_copilot, name='case_copilot'),
    path('analyses/<uuid:analysis_id>/disagreements', phase3_views.analysis_disagreements, name='analysis_disagreements'),
    path('analyses/<uuid:analysis_id>/replay', phase3_views.analysis_replay, name='analysis_replay'),
    path('feedback-dataset', phase3_views.feedback_dataset_list, name='feedback_dataset_list'),
    path('mcp/tools', phase3_views.mcp_tools_endpoint, name='mcp_tools_endpoint'),
    path('review-queue', views.review_queue, name='review_queue'),
    path('review-queue/<uuid:analysis_id>/workflow', views.review_workflow_action, name='review_workflow_action'),
    path('evaluation/cases', evaluation_views.evaluation_cases, name='evaluation_cases'),
    path('evaluation/cases/<uuid:case_id>/decisions', evaluation_views.evaluation_decisions, name='evaluation_decisions'),
    path('evaluation/summary', evaluation_views.evaluation_summary, name='evaluation_summary'),
    path('evaluation/run', evaluation_views.evaluation_run, name='evaluation_run'),
]