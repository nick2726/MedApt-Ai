'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ExternalLink, RefreshCw, Search } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, EmptyStatePanel, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import { apiRequest } from '@/utils/apiClient';

interface EvidenceDocument {
  id: string;
  title: string;
  publishingOrganization: string;
  publicationDate: string | null;
  version: string;
  sourceUrl: string;
  doi: string;
  sectionHeadings: string[];
  documentType: string;
  researchScope: string;
  licensingInfo: string;
  allowlisted: boolean;
  isStale: boolean;
  chunkCount: number;
}

interface RetrievedCitation {
  evidenceId: string;
  documentId: string;
  documentTitle: string;
  publishingOrganization: string;
  publicationDate: string | null;
  version?: string;
  sourceVersion?: string;
  sourceUrl: string;
  doi?: string;
  sectionReference: string;
  relevantPassage: string;
  relevanceScore?: number;
  rerankScore?: number;
  retrievalScore?: number;
  bm25Score?: number;
  denseScore?: number;
}

function EvidenceExplorerContent() {
  const [docs, setDocs] = useState<EvidenceDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [orgFilter, setOrgFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [query, setQuery] = useState('chest radiograph focal consolidation differential diagnosis limitations');
  const [mode, setMode] = useState<'hybrid_rerank' | 'hybrid' | 'bm25' | 'vector'>('hybrid_rerank');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<{
    status?: string;
    citations?: RetrievedCitation[];
    insufficientEvidence?: boolean;
    message?: string;
    reason?: string;
  } | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    const res = await apiRequest<{ documents?: EvidenceDocument[] }>({
      endpoint: '/api/knowledge/documents',
      method: 'GET',
      requiresAuth: true,
    });
    setLoadingDocs(false);
    if (!res.error && res.data?.documents) {
      setDocs(res.data.documents);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const organizations = useMemo(
    () => Array.from(new Set(docs.map((d) => d.publishingOrganization).filter(Boolean))).sort(),
    [docs],
  );
  const documentTypes = useMemo(
    () => Array.from(new Set(docs.map((d) => d.documentType).filter(Boolean))).sort(),
    [docs],
  );

  const filteredDocs = useMemo(
    () =>
      docs.filter((doc) => {
        if (orgFilter && doc.publishingOrganization !== orgFilter) return false;
        if (typeFilter && doc.documentType !== typeFilter) return false;
        return true;
      }),
    [docs, orgFilter, typeFilter],
  );

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    const res = await apiRequest<any>({
      endpoint: '/api/knowledge/search',
      method: 'POST',
      body: {
        query: query.trim(),
        mode,
        topK: 5,
        organization: orgFilter || undefined,
        documentType: typeFilter || undefined,
      },
      requiresAuth: true,
    });
    setSearching(false);
    if (res.error || !res.data) {
      setSearchError(res.error?.message || 'Unable to execute evidence retrieval.');
      return;
    }
    setSearchResult(res.data);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Evidence Explorer</h1>
          <p className="mt-1 text-sm muted-copy">
            Search approved clinical literature, filter sources, and inspect traceable citations and publication metadata.
          </p>
        </div>
        <button type="button" onClick={() => void loadDocuments()} className="secondary-action px-3 py-2 text-xs">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Refresh Sources
        </button>
      </div>

      {/* Literature Search Bar */}
      <section className="surface-card space-y-4 p-5" aria-labelledby="evidence-search-heading">
        <h2 id="evidence-search-heading" className="text-sm font-semibold">Search Approved Literature (Hybrid RAG)</h2>
        <form onSubmit={(e) => void handleSearch(e)} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_160px_140px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 muted-copy" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search clinical findings, guidelines, or differentials…"
              aria-label="Search clinical literature"
              className="field-control pl-9"
            />
          </div>
          <select
            aria-label="Filter by organization"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            className="field-control text-xs"
          >
            <option value="">All organizations</option>
            {organizations.map((org) => (
              <option key={org} value={org}>{org}</option>
            ))}
          </select>
          <select
            aria-label="Retrieval mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="field-control text-xs"
          >
            <option value="hybrid_rerank">Hybrid + Rerank</option>
            <option value="hybrid">Hybrid (BM25 + Vector)</option>
            <option value="vector">Dense Vector</option>
            <option value="bm25">Lexical BM25</option>
          </select>
          <button type="submit" disabled={searching} className="primary-action text-xs">
            {searching ? 'Searching…' : 'Retrieve Evidence'}
          </button>
        </form>

        {searchError && (
          <ClinicalAlert tone="danger" role="alert" title="Search error">
            {searchError}
          </ClinicalAlert>
        )}

        {searchResult && (
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            {searchResult.status === 'insufficient_evidence' || searchResult.insufficientEvidence || (searchResult.citations || []).length === 0 ? (
              <ClinicalAlert tone="warn" title="Insufficient supporting evidence">
                {searchResult.message || searchResult.reason || 'No approved passages exceeded the minimum retrieval relevance threshold.'}
              </ClinicalAlert>
            ) : (
              (searchResult.citations || []).map((c: RetrievedCitation) => {
                const displayScore = c.rerankScore ?? c.retrievalScore ?? c.relevanceScore;
                const displayVersion = c.sourceVersion || c.version || '1.0';
                return (
                  <article key={c.evidenceId} className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm">{c.documentTitle}</div>
                      <StatusBadge tone="info" className="tabular-nums">
                        Relevance {typeof displayScore === 'number' ? displayScore.toFixed(3) : 'N/A'}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 muted-copy">
                      <span>{c.publishingOrganization}</span>
                      <span>·</span>
                      <span>Version {displayVersion}</span>
                      {c.publicationDate && (
                        <>
                          <span>·</span>
                          <span>{c.publicationDate}</span>
                        </>
                      )}
                      {c.sectionReference && (
                        <>
                          <span>·</span>
                          <span>Section: {c.sectionReference}</span>
                        </>
                      )}
                    </div>
                    <p className="leading-5">{c.relevantPassage}</p>
                    {c.sourceUrl && (
                      <a
                        href={c.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline"
                      >
                        Source URL <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Approved Document Catalog (Read-Only for All Authorized Researchers/Clinicians) */}
      <section className="surface-card space-y-4 p-5" aria-labelledby="approved-corpus-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
            <h2 id="approved-corpus-title" className="text-sm font-semibold">
              Approved Literature Catalog ({filteredDocs.length})
            </h2>
          </div>
          <select
            aria-label="Filter by document type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="field-control w-auto py-1 text-xs"
          >
            <option value="">All document types</option>
            {documentTypes.map((dt) => (
              <option key={dt} value={dt}>{dt.replaceAll('_', ' ')}</option>
            ))}
          </select>
        </div>

        {loadingDocs ? (
          <div className="space-y-2.5">
            <SkeletonBlock className="h-16" />
            <SkeletonBlock className="h-16" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <EmptyStatePanel
            title="No matching documents"
            description="Adjust organization or document type filters to inspect approved knowledge sources."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredDocs.map((doc) => (
              <div key={doc.id} className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <strong className="text-sm">{doc.title}</strong>
                  <StatusBadge tone={doc.allowlisted ? 'success' : 'neutral'}>
                    {doc.publishingOrganization}
                  </StatusBadge>
                </div>
                <p className="muted-copy">
                  v{doc.version} · {doc.documentType.replaceAll('_', ' ')} · {doc.chunkCount} indexed chunks
                </p>
                {doc.researchScope && <p className="muted-copy">{doc.researchScope}</p>}
                <div className="flex flex-wrap items-center gap-3 pt-1 muted-copy">
                  {doc.doi && <span>DOI/ID: {doc.doi}</span>}
                  {doc.sourceUrl && (
                    <a href={doc.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--brand)] hover:underline">
                      Reference <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function EvidenceExplorerPage() {
  return (
    <ProtectedRoute>
      <EvidenceExplorerContent />
    </ProtectedRoute>
  );
}
