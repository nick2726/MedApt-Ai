from django.urls import path

from . import views

urlpatterns = [
    path('documents', views.knowledge_documents, name='knowledge_documents'),
    path('documents/<uuid:doc_id>/deprecate', views.deprecate_document, name='deprecate_document'),
    path('search', views.knowledge_search, name='knowledge_search'),
    path('evaluate', views.rag_evaluation_benchmark, name='rag_evaluation_benchmark'),
]
