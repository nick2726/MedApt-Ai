from django.urls import path
from . import evaluation_views, integration_views, views

urlpatterns = [
    path('integrations/status', integration_views.integration_status, name='integration_status'),
    path('upload-scan', views.upload_scan, name='upload_scan'),
    path('symptoms/transcribe', views.transcribe_symptoms, name='transcribe_symptoms'),
    path('diagnosis/multimodal', views.multimodal_diagnosis, name='multimodal_diagnosis'),
    path('analyses/<uuid:analysis_id>', views.analysis_detail, name='analysis_detail'),
    path('analyses/<uuid:analysis_id>/actions', views.analysis_action, name='analysis_action'),
    path('review-queue', views.review_queue, name='review_queue'),
    path('review-queue/<uuid:analysis_id>/workflow', views.review_workflow_action, name='review_workflow_action'),
    path('evaluation/cases', evaluation_views.evaluation_cases, name='evaluation_cases'),
    path('evaluation/cases/<uuid:case_id>/decisions', evaluation_views.evaluation_decisions, name='evaluation_decisions'),
]