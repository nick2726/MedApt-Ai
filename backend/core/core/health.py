"""Liveness and readiness endpoints for MedAdapt AI."""

from __future__ import annotations

import os
from django.conf import settings
from django.db import connections
from django.db.utils import OperationalError
from django.http import JsonResponse

from imaging_service.model.model_loader import ModelLoader
from knowledge_service.models import KnowledgeDocument


def health_view(request):
    """Lightweight process liveness probe (no external dependencies)."""
    return JsonResponse({'status': 'ok', 'service': 'medadapt-ai-backend'})


def ready_view(request):
    """Readiness probe verifying database connectivity, corpus readiness, and model artifact."""
    checks = {'database': 'ok', 'modelArtifact': 'ok', 'knowledgeCorpus': 'ok'}
    ready = True
    corpus_docs = 0

    try:
        with connections['default'].cursor() as cursor:
            cursor.execute('SELECT 1')
            cursor.fetchone()
        corpus_docs = KnowledgeDocument.objects.filter(is_active=True).count()
        if corpus_docs == 0:
            checks['knowledgeCorpus'] = 'unseeded'
    except OperationalError:
        checks['database'] = 'unavailable'
        checks['knowledgeCorpus'] = 'unavailable'
        ready = False

    loader = ModelLoader.get_instance()
    model_path = loader.get_model_path()
    if not os.path.isfile(model_path) or os.path.getsize(model_path) <= 0:
        checks['modelArtifact'] = 'missing'
        ready = False

    return JsonResponse(
        {
            'status': 'ready' if ready else 'not_ready',
            'checks': checks,
            'knowledgeCorpusDocs': corpus_docs,
            'integrations': {
                'ragEnabled': bool(getattr(settings, 'RAG_ENABLED', False)),
                'mcpEnabled': bool(getattr(settings, 'MCP_ENABLED', False)),
                'externalLlmConfigured': bool(os.getenv('GEMINI_API_KEY', '').strip()),
            },
            'modelVersion': loader.get_model_version() if checks['modelArtifact'] == 'ok' else 'unavailable',
        },
        status=200 if ready else 503,
    )
