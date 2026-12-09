import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import KnowledgeBasePage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApi = vi.mocked(apiRequest);

describe('KnowledgeBasePage', () => {
  it('loads curated documents and executes RAG evaluation comparison', async () => {
    mockedApi.mockImplementation(async ({ endpoint }) => {
      if (endpoint === '/api/knowledge/documents') {
        return {
          data: {
            count: 1,
            allowlistedDomains: ['who.int', 'nice.org.uk'],
            documents: [
              {
                id: 'doc-1',
                title: 'WHO Integrated Management & Radiography Role',
                publishingOrganization: 'WHO',
                publicationDate: '2024-11-12',
                version: '1.0',
                sourceUrl: 'https://www.who.int/health-topics/pneumonia',
                doi: 'WHO-REF',
                sectionHeadings: ['Clinical Context'],
                documentType: 'reference_summary',
                researchScope: 'Pneumonia',
                licensingInfo: 'WHO',
                contentChecksum: 'abcdef1234567890',
                allowlisted: true,
                isStale: false,
                chunkCount: 2,
              },
            ],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/mcp/tools') {
        return {
          data: { tools: [{ name: 'lookup_model_card', description: 'Lookup model metadata' }] },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/knowledge/evaluate') {
        return {
          data: {
            status: 'measured',
            recommendedMode: 'hybrid_rerank',
            strategies: [
              {
                mode: 'hybrid_rerank',
                precisionAtK: 0.88,
                recallAtK: 0.92,
                mrr: 0.95,
                ndcg: 0.93,
                citationCorrectness: 1.0,
                claimEvidenceSupport: 1.0,
                unsupportedClaimRate: 0.0,
                abstentionAppropriateness: 1.0,
                meanRetrievalLatencyMs: 2.1,
                meanEndToEndLatencyMs: 3.4,
              },
            ],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return { data: {}, error: null, statusCode: 200, loading: false };
    });

    render(<KnowledgeBasePage />);

    expect(await screen.findByText('WHO Integrated Management & Radiography Role')).toBeInTheDocument();
    expect(screen.getByText('Run lookup_model_card')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Compare BM25 vs Vector vs Hybrid/i }));
    expect(await screen.findByText(/Recommended configuration:/i)).toBeInTheDocument();
    expect(screen.getAllByText('hybrid_rerank').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('0.950')).toBeInTheDocument();
  });
});
