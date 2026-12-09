"""REST API views for Clinical Knowledge Base administration and Hybrid RAG search."""

from __future__ import annotations

from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from auth_service.authentication import CookieJWTAuthentication

from .ingestion import ALLOWLISTED_ORGANIZATIONS, ingest_document
from .models import KnowledgeDocument
from .rag_evaluation import run_rag_evaluation_comparison
from .rag_pipeline import retrieve_evidence
from .seed_corpus import seed_default_corpus


def _serialize_doc(doc: KnowledgeDocument) -> dict:
    return {
        'id': str(doc.id),
        'title': doc.title,
        'publishingOrganization': doc.publishing_organization,
        'authors': doc.authors,
        'publicationDate': doc.publication_date.isoformat() if doc.publication_date else None,
        'version': doc.version,
        'sourceUrl': doc.source_url,
        'doi': doc.doi_or_identifier,
        'sectionHeadings': doc.section_headings,
        'documentType': doc.document_type,
        'researchScope': doc.research_scope,
        'licensingInfo': doc.licensing_info,
        'rawFormat': doc.raw_format,
        'contentChecksum': doc.content_checksum,
        'isActive': doc.is_active,
        'isDeprecated': doc.is_deprecated,
        'isStale': doc.is_stale,
        'allowlisted': doc.source.is_allowlisted,
        'trustTier': doc.source.trust_tier,
        'chunkCount': doc.chunks.count(),
        'ingestedAt': doc.ingested_at.isoformat(),
    }


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser, JSONParser])
@csrf_protect
def knowledge_documents(request):
    if request.method == 'GET':
        if request.query_params.get('autoSeed', 'true').lower() != 'false' and KnowledgeDocument.objects.count() == 0:
            seed_default_corpus()
        include_inactive = request.query_params.get('includeInactive', 'false').lower() == 'true'
        qs = KnowledgeDocument.objects.select_related('source').prefetch_related('chunks')
        if not include_inactive:
            qs = qs.filter(is_active=True, is_deprecated=False)
        docs = [_serialize_doc(d) for d in qs[:100]]
        return Response({
            'count': len(docs),
            'allowlistedDomains': sorted(ALLOWLISTED_ORGANIZATIONS.keys()),
            'documents': docs,
        }, status=status.HTTP_200_OK)

    if not getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
        return Response(
            {'error': 'Reviewer or admin role is required to ingest knowledge-base documents.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    data = request.data
    raw_format = str(data.get('rawFormat') or 'markdown').strip().lower()
    if raw_format not in {'markdown', 'html', 'text', 'pdf', 'json'}:
        return Response({'error': 'Unsupported rawFormat.'}, status=status.HTTP_400_BAD_REQUEST)

    if 'file' in request.FILES:
        uploaded = request.FILES['file']
        content: str | bytes = uploaded.read(5 * 1024 * 1024)
    else:
        content = data.get('content', '')

    title = str(data.get('title') or '').strip()
    source_name = str(data.get('sourceName') or '').strip()
    org = str(data.get('publishingOrganization') or '').strip()
    if not title or not source_name or not org or not content:
        return Response(
            {'error': 'title, sourceName, publishingOrganization, and content (or file) are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        res = ingest_document(
            title=title,
            content=content,
            raw_format=raw_format,
            source_name=source_name,
            publishing_organization=org,
            source_url=str(data.get('sourceUrl') or '').strip(),
            doi_or_identifier=str(data.get('doi') or '').strip(),
            publication_date=data.get('publicationDate') or None,
            version=str(data.get('version') or '1.0').strip(),
            document_type=str(data.get('documentType') or 'open_access_research').strip(),
            research_scope=str(data.get('researchScope') or 'Thoracic radiography & pneumonia research support').strip(),
            licensing_info=str(data.get('licensingInfo') or '').strip(),
            allow_unverified=bool(data.get('allowUnverified') is True and request.user.is_staff),
        )
        return Response(res, status=status.HTTP_201_CREATED if res['status'] != 'duplicate_skipped' else status.HTTP_200_OK)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def deprecate_document(request, doc_id):
    if not getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
        return Response({'error': 'Reviewer or admin role is required.'}, status=status.HTTP_403_FORBIDDEN)
    try:
        doc = KnowledgeDocument.objects.get(id=doc_id)
    except KnowledgeDocument.DoesNotExist:
        return Response({'error': 'Document not found.'}, status=status.HTTP_404_NOT_FOUND)
    doc.is_deprecated = True
    doc.is_active = False
    doc.save(update_fields=['is_deprecated', 'is_active'])
    return Response(_serialize_doc(doc), status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def knowledge_search(request):
    if KnowledgeDocument.objects.count() == 0:
        seed_default_corpus()
    query = str(request.data.get('query') or '').strip()
    mode = str(request.data.get('mode') or 'hybrid_rerank').strip()
    if mode not in {'bm25', 'vector', 'hybrid', 'hybrid_rerank'}:
        return Response({'error': 'Unsupported retrieval mode.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        top_k = min(max(int(request.data.get('topK', 4)), 1), 10)
        min_score = float(request.data.get('minScore', 0.18))
    except (TypeError, ValueError):
        return Response({'error': 'Invalid topK or minScore parameter.'}, status=status.HTTP_400_BAD_REQUEST)

    result = retrieve_evidence(
        query,
        top_k=top_k,
        mode=mode,
        min_relevance_score=min_score,
        document_type=request.data.get('documentType') or None,
        organization=request.data.get('organization') or None,
        fresh_only=bool(request.data.get('freshOnly', False)),
    )
    return Response(result, status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def rag_evaluation_benchmark(request):
    """Run live comparison across BM25, Vector, Hybrid, and Hybrid+Rerank over curated KB."""
    return Response(run_rag_evaluation_comparison(top_k=3), status=status.HTTP_200_OK)
