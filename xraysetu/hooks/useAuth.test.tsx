import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './useAuth';
import { apiRequest } from '@/utils/apiClient';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

function Probe() {
  const { user, isLoading, isAuthenticatedUser, logout } = useAuth();
  if (isLoading) return <div>loading</div>;
  return (
    <div>
      <span>{isAuthenticatedUser ? `auth:${user?.username}` : 'guest'}</span>
      <button type="button" onClick={() => void logout()}>Logout</button>
    </div>
  );
}

describe('AuthProvider live session verification', () => {
  afterEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('clears stale sessionStorage when backend profile returns 401', async () => {
    sessionStorage.setItem('userData', JSON.stringify({ username: 'stale-user' }));
    mockedApiRequest.mockResolvedValueOnce({
      data: null,
      error: new Error('Unauthorized'),
      statusCode: 401,
      loading: false,
    });

    render(<AuthProvider><Probe /></AuthProvider>);

    expect(await screen.findByText('guest')).toBeInTheDocument();
    expect(sessionStorage.getItem('userData')).toBeNull();
  });

  it('hydrates authenticated user from /auth/profile/ and awaits logout', async () => {
    mockedApiRequest
      .mockResolvedValueOnce({
        data: { username: 'clinician1', role: 'clinician' },
        error: null,
        statusCode: 200,
        loading: false,
      })
      .mockResolvedValueOnce({
        data: { message: 'Logout successful' },
        error: null,
        statusCode: 200,
        loading: false,
      });

    render(<AuthProvider><Probe /></AuthProvider>);

    expect(await screen.findByText('auth:clinician1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    await waitFor(() => expect(mockedApiRequest).toHaveBeenCalledWith(expect.objectContaining({
      endpoint: '/auth/logout/',
      method: 'POST',
    })));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/login'));
    expect(sessionStorage.getItem('userData')).toBeNull();
  });

  it('handles unauthenticated /auth/session/ cleanly without firing /auth/refresh/ or /auth/profile/', async () => {
    sessionStorage.setItem('userData', JSON.stringify({ username: 'stale-user' }));
    mockedApiRequest.mockResolvedValueOnce({
      data: { authenticated: false, hasRefreshSession: false, user: null, csrfToken: 'tok-123' },
      error: null,
      statusCode: 200,
      loading: false,
    });

    render(<AuthProvider><Probe /></AuthProvider>);

    expect(await screen.findByText('guest')).toBeInTheDocument();
    expect(sessionStorage.getItem('userData')).toBeNull();
    expect(mockedApiRequest).toHaveBeenCalledTimes(1);
    expect(mockedApiRequest).toHaveBeenCalledWith(expect.objectContaining({ endpoint: '/auth/session/' }));
  });
});
