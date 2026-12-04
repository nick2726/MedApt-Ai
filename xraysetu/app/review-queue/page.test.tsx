import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ReviewQueuePage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

const queueResponse = {
  count: 1,
  limit: 100,
  offset: 0,
  results: [{
    id: 'analysis-1',
    created_at: '2026-01-01T10:00:00Z',
    completed_at: null,
    status: 'needs_review',
    status_reason: 'Quality requires review',
    is_demo: false,
    human_review_status: 'unreviewed',
    owner_username: 'owner',
    assigned_to_username: null,
    assigned_department: '',
    priority: 'urgent',
    due_at: null,
    assignment_status: 'unassigned',
    review_rationale: '',
    review_agreement: 'not_recorded',
    correction_reason: '',
    follow_up_required: null,
    model_name: 'test-model',
    model_version: '1',
    quality_status: 'needs_review',
    clinical_setting: 'emergency',
    urgency: 'urgent',
    event_count: 1,
    timeline: [{ eventType: 'analysis_created', createdAt: '2026-01-01T10:00:00Z' }],
  }],
};

afterEach(() => vi.clearAllMocks());

describe('ReviewQueuePage', () => {
  it('loads a minimal queue item and saves structured notes', async () => {
    mockedApiRequest.mockResolvedValue({ data: queueResponse, error: null, statusCode: 200, loading: false });

    render(<ReviewQueuePage />);

    expect(await screen.findByText('Clinician review queue')).toBeInTheDocument();
    expect(screen.getByText('Case details')).toBeInTheDocument();
    expect(screen.getByText('analysis-1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save review notes' }));

    await waitFor(() => expect(mockedApiRequest).toHaveBeenCalledWith(expect.objectContaining({
      endpoint: '/api/review-queue/analysis-1/workflow',
      method: 'POST',
      body: expect.objectContaining({ action: 'review_notes' }),
    })));
  });
});
