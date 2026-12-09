import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EvidenceExplorerPage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApi = vi.mocked(apiRequest);

describe('EvidenceExplorerPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders backend rerankScore citations and handles insufficient_evidence without crashing', async () => {
    mockedApi.mockResolvedValueOnce({
      data: {
        documents: [
          {
            id: 'doc-1',
            title: 'WHO Guidance',
            publishingOrganization: 'WHO',
            publicationDate: '2025-01-01',
            version: '1.0',
            sourceUrl: 'https://www.who.int/test',
            doi: 'WHO-1',
            sectionHeadings: ['Overview'],
            documentType: 'guideline',
            researchScope: 'Thoracic imaging',
            licensingInfo: 'CC-BY',
            allowlisted: true,
            isStale: false,
            chunkCount: 2,
          },
        ],
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    render(<EvidenceExplorerPage />);
    expect(await screen.findByText('WHO Guidance')).toBeInTheDocument();

    mockedApi.mockResolvedValueOnce({
      data: {
        status: 'available',
        citations: [
          {
            evidenceId: 'ev-1',
            documentId: 'doc-1',
            documentTitle: 'CDC CAP Overview',
            publishingOrganization: 'CDC',
            publicationDate: '2025-01-15',
            sourceVersion: '1.0',
            sourceUrl: 'https://www.cdc.gov/test',
            sectionReference: 'Differential',
            relevantPassage: 'Clinical correlation is required.',
            rerankScore: 0.842,
            retrievalScore: 0.79,
          },
        ],
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    fireEvent.click(screen.getByRole('button', { name: /Retrieve Evidence/i }));
    expect(await screen.findByText('CDC CAP Overview')).toBeInTheDocument();
    expect(screen.getByText('Relevance 0.842')).toBeInTheDocument();

    mockedApi.mockResolvedValueOnce({
      data: {
        status: 'insufficient_evidence',
        citations: [],
        message: 'Query falls outside curated clinical vocabulary.',
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    fireEvent.click(screen.getByRole('button', { name: /Retrieve Evidence/i }));
    expect(await screen.findByText('Insufficient supporting evidence')).toBeInTheDocument();
    expect(screen.getByText(/outside curated clinical vocabulary/i)).toBeInTheDocument();
  });
});
