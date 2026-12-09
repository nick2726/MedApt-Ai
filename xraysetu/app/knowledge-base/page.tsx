'use client';

import { FormEvent, useEffect, useState } from 'react';
import { BookOpen, Database, ExternalLink, FlaskConical, Network, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { apiRequest } from '@/utils/apiClient';

interface KBDocument {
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
  contentChecksum: string;
  allowlisted: boolean;
  isStale: boolean;
  chunkCount: number;
}

interface RagBenchmarkRow {
  mode: string;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  ndcg: number;
  citationCorrectness: number;
  claimEvidenceSupport: number;
  unsupportedClaimRate: number;
  abstentionAppropriateness: number;
  meanRetrievalLatencyMs: number;
  meanEndToEndLatencyMs: number;
}

function KnowledgeBaseWorkspace() {
  const [docs, setDocs] = useState<KBDocument[]>([]);
  const [allowlistDomains, setAllowlistDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('consolidation atelectasis chest radiograph limitations');
  const [searchMode, setSearchMode] = useState<'hybrid_rerank' | 'hybrid' | 'bm25' | 'vector'>('hybrid_rerank');
  const [searchResult, setSearchResult] = useState<any>(null);
  const [benchmark, setBenchmark] = useState<{ recommendedMode?: string; strategies?: RagBenchmarkRow[]; disclaimer?: string } | null>(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newOrg, setNewOrg] = useState('WHO');
  const [newUrl, setNewUrl] = useState('https://www.who.int/health-topics/pneumonia');
  const [newContent, setNewContent] = useState('');
  const [ingestMessage, setIngestMessage] = useState('');

  const [mcpTools, setMcpTools] = useState<Array<{ name: string; description: string }>>([]);
  const [mcpResult, setMcpResult] = useState<any>(null);

  const loadDocs = async () => {
    setLoading(true);
    const [docsRes, mcpRes] = await Promise.all([
      apiRequest<{ documents?: KBDocument[]; allowlistedDomains?: string[] }>({
        endpoint: '/api/knowledge/documents',
        method: 'GET',
        requiresAuth: true,
      }),
      apiRequest<{ tools?: Array<{ name: string; description: string }> }>({
        endpoint: '/api/mcp/tools',
        method: 'GET',
        requiresAuth: true,
      }),
    ]);
    setLoading(false);
    if (!docsRes.error && docsRes.data) {
      setDocs(docsRes.data.documents || []);
      setAllowlistDomains(docsRes.data.allowlistedDomains || []);
    }
    if (!mcpRes.error && mcpRes.data?.tools) {
      setMcpTools(mcpRes.data.tools);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, []);

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest({
      endpoint: '/api/knowledge/search',
      method: 'POST',
      body: { query: searchQuery, mode: searchMode, topK: 4 },
      requiresAuth: true,
    });
    if (!res.error) setSearchResult(res.data);
  };

  const runRagBenchmark = async () => {
    setBenchmarkLoading(true);
    const res = await apiRequest<any>({
      endpoint: '/api/knowledge/evaluate',
      method: 'GET',
      requiresAuth: true,
    });
    setBenchmarkLoading(false);
    if (!res.error && res.data) setBenchmark(res.data);
  };

  const submitIngest = async (e: FormEvent) => {
    e.preventDefault();
    setIngestMessage('');
    const res = await apiRequest({
      endpoint: '/api/knowledge/documents',
      method: 'POST',
      body: {
        title: newTitle,
        sourceName: `${newOrg} Submission`,
        publishingOrganization: newOrg,
        sourceUrl: newUrl,
        content: newContent,
        rawFormat: 'markdown',
      },
      requiresAuth: true,
    });
    if (res.error) {
      setIngestMessage(res.error.message);
      return;
    }
    setIngestMessage('Document ingested and embedded cleanly.');
    setNewTitle('');
    setNewContent('');
    void loadDocs();
  };

  const handleDeprecate = async (docId: string) => {
    const res = await apiRequest({
      endpoint: `/api/knowledge/documents/${docId}/deprecate`,
      method: 'POST',
      body: {},
      requiresAuth: true,
    });
    if (!res.error) void loadDocs();
  };

  const invokeMcp = async (tool: string) => {
    const res = await apiRequest({
      endpoint: '/api/mcp/tools',
      method: 'POST',
      body: {
        tool,
        arguments: tool === 'search_approved_kb' ? { query: searchQuery, topK: 2 } : {},
      },
      requiresAuth: true,
    });
    setMcpResult(res.error ? { error: res.error.message } : res.data);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-100">Clinical Knowledge Base &amp; RAG Console</h1>
        <p className="mt-2 text-sm text-slate-300">
          Inspect allowlisted open-access sources, test hybrid BM25 + dense vector retrieval, compare retrieval benchmarks, and audit restricted read-only MCP tools.
        </p>
        {allowlistDomains.length > 0 && (
          <p className="mt-2 text-xs text-cyan-300">
            Allowlisted domains: {allowlistDomains.join(', ')}
          </p>
        )}
      </div>

      <section className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <Search className="h-5 w-5 text-cyan-300" /> Hybrid RAG Explorer
          </h2>
          <select
            value={searchMode}
            onChange={(e) => setSearchMode(e.target.value as any)}
            aria-label="Retrieval mode"
            className="field-control w-auto px-3 py-1.5 text-sm"
          >
            <option value="hybrid_rerank">Hybrid RRF + Rerank</option>
            <option value="hybrid">Hybrid RRF</option>
            <option value="bm25">BM25 Lexical</option>
            <option value="vector">Dense Vector Cosine</option>
          </select>
        </div>
        <form onSubmit={runSearch} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Query medical guidelines, chest X-ray differential, or uncertainty thresholds"
            className="field-control flex-1"
          />
          <button type="submit" className="primary-action px-4 py-2 text-sm">Retrieve evidence</button>
        </form>

        {searchResult && (
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="rounded bg-slate-800 px-2 py-1 font-semibold">Status: {searchResult.status}</span>
              <span>Mode: {searchResult.mode}</span>
              <span>Latency: {searchResult.timingsMs?.totalMs} ms</span>
            </div>
            {(searchResult.citations || []).map((c: any) => (
              <div key={c.evidenceId} className="rounded-xl border border-slate-700 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong className="text-cyan-200">{c.documentTitle} · {c.sectionReference}</strong>
                  <span className="text-xs text-slate-400">
                    rerank={c.rerankScore} | retrieval={c.retrievalScore} | bm25={c.bm25Score} | dense={c.denseScore}
                  </span>
                </div>
                <p className="mt-2 text-slate-200">{c.relevantPassage}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span>{c.publishingOrganization} (v{c.sourceVersion})</span>
                  {c.sourceUrl && (
                    <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-300 hover:underline">
                      Source <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <FlaskConical className="h-5 w-5 text-cyan-300" /> RAG Retrieval Evaluation Benchmark
          </h2>
          <button
            type="button"
            onClick={() => void runRagBenchmark()}
            disabled={benchmarkLoading}
            className="primary-action px-4 py-2 text-xs"
          >
            {benchmarkLoading ? 'Running comparison…' : 'Compare BM25 vs Vector vs Hybrid + Rerank'}
          </button>
        </div>

        {benchmark?.strategies && (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-2 text-xs text-emerald-300">Recommended configuration: <strong>{benchmark.recommendedMode}</strong></p>
            <table className="w-full text-left text-xs text-slate-200">
              <thead className="border-b border-slate-700 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Strategy</th>
                  <th className="py-2 pr-3">Precision@3</th>
                  <th className="py-2 pr-3">Recall@3</th>
                  <th className="py-2 pr-3">MRR</th>
                  <th className="py-2 pr-3">NDCG</th>
                  <th className="py-2 pr-3">Citation Correctness</th>
                  <th className="py-2 pr-3">Abstention</th>
                  <th className="py-2 pr-3">Latency (ms)</th>
                </tr>
              </thead>
              <tbody>
                {benchmark.strategies.map((row) => (
                  <tr key={row.mode} className="border-b border-slate-800">
                    <td className="py-2 pr-3 font-semibold text-cyan-200">{row.mode}</td>
                    <td className="py-2 pr-3">{row.precisionAtK.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.recallAtK.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.mrr.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.ndcg.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.citationCorrectness.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.abstentionAppropriateness.toFixed(3)}</td>
                    <td className="py-2 pr-3">{row.meanEndToEndLatencyMs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surface-card p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
          <Database className="h-5 w-5 text-cyan-300" /> Ingested Knowledge Documents ({docs.length})
        </h2>
        {loading ? (
          <p className="mt-3 text-sm text-slate-400">Loading knowledge corpus…</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {docs.map((doc) => (
              <div key={doc.id} className="rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <strong className="text-sm text-slate-100">{doc.title}</strong>
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-950 px-2 py-0.5 text-emerald-200">
                    <ShieldCheck className="h-3 w-3" /> {doc.allowlisted ? 'Allowlisted' : 'Unverified'}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">{doc.publishingOrganization} · v{doc.version} · {doc.chunkCount} chunks</p>
                <p className="mt-1 text-slate-400">SHA-256: {doc.contentChecksum.slice(0, 16)}… · {doc.isStale ? 'Needs freshness check' : 'Fresh'}</p>
                <div className="mt-2 flex items-center justify-between">
                  <a href={doc.sourceUrl || '#'} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">
                    Provenance link
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDeprecate(doc.id)}
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Deprecate
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={submitIngest} className="mt-6 space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Plus className="h-4 w-4 text-cyan-300" /> Ingest Allowlisted Document (Reviewer/Admin role)
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Document title" className="field-control text-sm" required />
            <input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} placeholder="Organization" className="field-control text-sm" required />
            <input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://www.who.int/..." className="field-control text-sm" required />
          </div>
          <textarea value={newContent} onChange={(e) => setNewContent(e.target.value)} placeholder="## Section Heading&#10;Markdown clinical reference content..." rows={3} className="field-control text-sm" required />
          <div className="flex items-center gap-3">
            <button type="submit" className="primary-action px-4 py-2 text-xs">Ingest &amp; embed</button>
            {ingestMessage && <span className="text-xs text-cyan-200">{ingestMessage}</span>}
          </div>
        </form>
      </section>

      <section className="surface-card p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
          <Network className="h-5 w-5 text-cyan-300" /> Restricted Read-Only MCP Tools
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {mcpTools.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={() => void invokeMcp(t.name)}
              disabled={t.name === 'get_evidence_metadata' || t.name === 'read_case_summary'}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500 disabled:opacity-40"
              title={t.description}
            >
              Run {t.name}
            </button>
          ))}
        </div>
        {mcpResult && (
          <pre className="mt-3 max-h-56 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
            {JSON.stringify(mcpResult, null, 2)}
          </pre>
        )}
      </section>
    </div>
  );
}

export default function KnowledgeBasePage() {
  return (
    <ProtectedRoute>
      <KnowledgeBaseWorkspace />
    </ProtectedRoute>
  );
}
