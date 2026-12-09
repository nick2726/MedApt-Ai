import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApi = vi.mocked(apiRequest);

describe('DashboardPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders clean overview cards, 3 quick actions, and recent cases without heavy clinical tools', async () => {
    mockedApi.mockResolvedValueOnce({
      data: {
        count: 2,
        limit: 100,
        offset: 0,
        results: [
          {
            id: 'case-11112222',
            created_at: '2026-12-01T10:00:00Z',
            status: 'complete',
            status_reason: '',
            is_demo: false,
            human_review_status: 'reviewed',
            owner_username: 'clinician',
            assigned_department: '',
            priority: 'routine',
            assignment_status: 'completed',
            review_rationale: '',
            review_agreement: 'agree',
            correction_reason: '',
            model_name: 'Bundled CNN',
            model_version: 'v1',
            quality_status: 'passed',
            clinical_setting: 'outpatient',
            event_count: 2,
            timeline: [],
          },
          {
            id: 'case-33334444',
            created_at: '2026-12-02T10:00:00Z',
            status: 'needs_review',
            status_reason: 'Low contrast',
            is_demo: false,
            human_review_status: 'unreviewed',
            owner_username: 'clinician',
            assigned_department: '',
            priority: 'urgent',
            assignment_status: 'unassigned',
            review_rationale: '',
            review_agreement: 'not_recorded',
            correction_reason: '',
            model_name: 'Bundled CNN',
            model_version: 'v1',
            quality_status: 'needs_review',
            clinical_setting: 'emergency',
            event_count: 1,
            timeline: [],
          },
        ],
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Welcome back.')).toBeInTheDocument();
    expect(screen.getByText('Total Research Cases')).toBeInTheDocument();
    expect(screen.getByText('Completed Analyses')).toBeInTheDocument();
    expect(screen.getByText('Pending Reviews')).toBeInTheDocument();
    expect(screen.getByText('Cases Requiring Review')).toBeInTheDocument();

    expect(screen.getByText('Start New Analysis')).toBeInTheDocument();
    expect(screen.getByText('View Research Cases')).toBeInTheDocument();
    expect(screen.getByText('Open Review Queue')).toBeInTheDocument();

    expect(screen.getByText('case-111')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View Case' })[0]).toHaveAttribute('href', '/dashboard/cases/case-11112222');

    // Dashboard restrictions
    expect(screen.queryByText(/Chest Radiograph Viewport/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Decision replay timeline/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ROC Curve/i)).not.toBeInTheDocument();
  });
});
