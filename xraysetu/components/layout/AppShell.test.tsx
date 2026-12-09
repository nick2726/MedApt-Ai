import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell';

let mockPathname = '/';
let mockAuthState = {
  isAuthenticatedUser: false,
  user: null as null | { username?: string; role?: string; is_staff?: boolean },
  logout: vi.fn(),
};

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/hooks/useAuth', () => ({
  default: () => mockAuthState,
  hasAdminAccess: (u: { role?: string; is_staff?: boolean } | null) =>
    Boolean(u && (u.is_staff || u.role === 'admin' || u.role === 'reviewer')),
}));

describe('AppShell navigation architecture', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders minimal public navigation on landing route without exposing internal dashboards', () => {
    mockPathname = '/';
    mockAuthState = { isAuthenticatedUser: false, user: null, logout: vi.fn() };

    render(<AppShell><div>Landing</div></AppShell>);

    expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get Started' })).toBeInTheDocument();
    expect(screen.queryByText('Research Analytics')).not.toBeInTheDocument();
    expect(screen.queryByText('Knowledge Base')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Toggle public navigation' }));
    expect(screen.getByRole('navigation', { name: 'Mobile public navigation' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Live Demo' }).length).toBeGreaterThanOrEqual(1);
  });

  it('hides Administration section from standard clinicians and shows it for admins', () => {
    mockPathname = '/dashboard';
    mockAuthState = { isAuthenticatedUser: true, user: { username: 'doc1', role: 'clinician' }, logout: vi.fn() };

    const { rerender } = render(<AppShell><div>Dashboard</div></AppShell>);
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Evidence Explorer' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Knowledge Base' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit Logs' })).not.toBeInTheDocument();

    mockAuthState = { isAuthenticatedUser: true, user: { username: 'admin1', role: 'admin', is_staff: true }, logout: vi.fn() };
    rerender(<AppShell><div>Dashboard</div></AppShell>);
    expect(screen.getByRole('link', { name: 'Knowledge Base' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audit Logs' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
  });
});
