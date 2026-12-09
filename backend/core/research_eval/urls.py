from django.urls import path
from . import views

urlpatterns = [
    path('experiments', views.experiments_list_create, name='research_experiments'),
    path('experiments/<uuid:experiment_id>/cases', views.experiment_add_case, name='research_experiment_add_case'),
    path('experiments/<uuid:experiment_id>/participants', views.experiment_enroll_participant, name='research_experiment_enroll'),
    path('experiments/<uuid:experiment_id>/assign', views.experiment_assign_sessions, name='research_experiment_assign'),
    path('experiments/<uuid:experiment_id>/run-ai-only', views.experiment_run_ai_only, name='research_experiment_ai_only'),
    path('experiments/<uuid:experiment_id>/metrics', views.experiment_metrics, name='research_experiment_metrics'),
    path('sessions', views.my_sessions, name='research_my_sessions'),
    path('sessions/<uuid:session_id>', views.session_detail, name='research_session_detail'),
    path('sessions/<uuid:session_id>/adapt-mode', views.session_adapt_mode, name='research_session_adapt_mode'),
    path('sessions/<uuid:session_id>/copilot', views.session_copilot, name='research_session_copilot'),
    path('sessions/<uuid:session_id>/submit', views.session_submit, name='research_session_submit'),
    path('benchmarks', views.benchmark_runs_view, name='research_benchmarks'),
]
