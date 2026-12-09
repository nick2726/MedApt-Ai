'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Database, Lock, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';
import { apiRequest } from '@/utils/apiClient';

interface AdminKBDocument {
  id: string;
  title: string;
  publishingOrganization: string;
  version: string;
  sourceUrl: string;
  doi: string;
  documentType: string;
  contentChecksum: string;
  isActive: boolean;
  isDeprecated: boolean;
  isStale: boolean;
  allowlisted: boolean;
  chunkCount: number;
  ingestedAt: string;
}

function AdminKnowledgeBaseContent() {
  const { user } = useAuth();
  const isAdmin = hasAdminAccess(user);

  const [docs, setDocs] = useState<AdminKBDocument[]>([]);
  const [allowlistDomains, setAllowlistDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [org, setOrg] = useState('WHO');
  const [sourceName, setSourceName] = useState('WHO Open Access');
  const [sourceUrl, setSourceUrl] = useState('https://www.who.int/health-topics/pneumonia');
  const [version, setVersion] = useState('1.0');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAdminDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{ documents?: AdminKBDocument[]; allowlistedDomains?: string[] }>({
      endpoint: '/api/knowledge/documents?includeInactive=true',
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Unable to load knowledge base registry.');
      return;
    }
    setDocs(res.data.documents || []);
    setAllowlistDomains(res.data.allowlistedDomains || []);
  }, []);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminDocs();
    } else {
      setLoading(false);
    }
  }, [isAdmin, loadAdminDocs]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ClinicalAlert
          tone="warn"
          title="Administrator or Reviewer Access Required"
          action={
            <Link href="/dashboard/evidence" className="secondary-action px-3 py-1.5 text-xs">
              Open Evidence Explorer
            </Link>
          }
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Knowledge base ingestion and deprecation controls are restricted to reviewer and administrator accounts. Standard users can inspect approved literature in Evidence Explorer.
          </span>
        </ClinicalAlert>
      </div>
    );
  }

  const handleIngest = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);
    const res = await apiRequest<{ status?: string; chunkCount?: number }>({
      endpoint: '/api/knowledge/documents',
      method: 'POST',
      body: {
        title,
        sourceName,
        publishingOrganization: org,
        sourceUrl,
        version,
        rawFormat: 'markdown',
        content,
      },
      requiresAuth: true,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Document ingestion failed.');
      return;
    }
    setMessage(`Ingestion ${res.data.status || 'completed'} (${res.data.chunkCount ?? 0} chunks indexed).`);
    setTitle('');
    setContent('');
    await loadAdminDocs();
  };

  const handleDeprecate = async (docId: string) => {
    setMessage(null);
    setError(null);
    const res = await apiRequest({
      endpoint: `/api/knowledge/documents/${docId}/deprecate`,
      method: 'POST',
      requiresAuth: true,
    });
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setMessage('Document marked deprecated and removed from active retrieval.');
    await loadAdminDocs();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Knowledge Base Administration</h1>
          <p className="mt-1 text-sm muted-copy">
            Manage approved documents, ingestion status, SHA-256 versions, and source availability.
          </p>
        </div>
        <button type="button" onClick={() => void loadAdminDocs()} className="secondary-action px-3 py-2 text-xs">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Refresh Registry
        </button>
      </div>

      {error && <ClinicalAlert tone="danger" role="alert" title="Knowledge Base Error">{error}</ClinicalAlert>}
      {message && <ClinicalAlert tone="success" role="status" title="Knowledge Base Updated">{message}</ClinicalAlert>}

      {/* Allowlist Summary */}
      <section className="surface-card p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
          Allowlisted Open-Access Domains
        </div>
        <p className="font-mono text-xs muted-copy">
          {allowlistDomains.length > 0 ? allowlistDomains.join(' · ') : 'Loading allowlist…'}
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)]">
        {/* Document Status Table */}
        <section className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Indexed Documents &amp; Availability ({docs.length})</h2>
          </div>
          {loading ? (
            <div className="space-y-2.5">
              <SkeletonBlock className="h-16" />
              <SkeletonBlock className="h-16" />
            </div>
          ) : (
            <div className="space-y-2.5">
              {docs.map((doc) => (
                <div key={doc.id} className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <strong className="text-sm">{doc.title}</strong>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge tone={doc.isActive && !doc.isDeprecated ? 'success' : 'warn'}>
                        {doc.isDeprecated ? 'Deprecated' : doc.isActive ? 'Active' : 'Inactive'}
                      </StatusBadge>
                      {!doc.isDeprecated && (
                        <button
                          type="button"
                          onClick={() => void handleDeprecate(doc.id)}
                          aria-label={`Deprecate ${doc.title}`}
                          className="secondary-action px-2 py-1 text-[11px]"
                        >
                          <Trash2 className="mr-1 h-3 w-3" aria-hidden="true" />
                          Deprecate
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 muted-copy">
                    <span>{doc.publishingOrganization}</span>
                    <span>·</span>
                    <span>v{doc.version}</span>
                    <span>·</span>
                    <span className="tabular-nums">{doc.chunkCount} chunks</span>
                    <span>·</span>
                    <span className="font-mono">SHA {doc.contentChecksum.slice(0, 12)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ingestion Form */}
        <section className="surface-card p-5">
          <div className="mb-4 flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Ingest Approved Document</h2>
          </div>
          <form onSubmit={(e) => void handleIngest(e)} className="space-y-3 text-xs">
            <label className="block font-medium muted-copy">
              Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} required className="field-control mt-1" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block font-medium muted-copy">
                Organization
                <input value={org} onChange={(e) => setOrg(e.target.value)} required className="field-control mt-1" />
              </label>
              <label className="block font-medium muted-copy">
                Version
                <input value={version} onChange={(e) => setVersion(e.target.value)} required className="field-control mt-1" />
              </label>
            </div>
            <label className="block font-medium muted-copy">
              Source Name
              <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} required className="field-control mt-1" />
            </label>
            <label className="block font-medium muted-copy">
              Allowlisted Source URL
              <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} required className="field-control mt-1" />
            </label>
            <label className="block font-medium muted-copy">
              Markdown / Text Content
              <textarea value={content} onChange={(e) => setContent(e.target.value)} required rows={5} className="field-control mt-1" />
            </label>
            <button type="submit" disabled={submitting} className="primary-action w-full text-xs">
              {submitting ? 'Ingesting & Indexing…' : 'Ingest & Index Document'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export default function AdminKnowledgeBasePage() {
  return (
    <ProtectedRoute>
      <AdminKnowledgeBaseContent />
    </ProtectedRoute>
  );
}
