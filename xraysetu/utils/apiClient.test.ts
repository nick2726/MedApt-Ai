import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './apiClient';
import { isAuthError, isValidationError } from './errorHandling';

describe('apiRequest cookie authentication', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'csrftoken=; Max-Age=0';
  });

  it('uses credentials and CSRF headers without browser-readable JWTs', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => 'application/json' },
        json: async () => ({ status: 'complete' }),
      });
    vi.stubGlobal('fetch', fetchMock);
    document.cookie = 'csrftoken=test-csrf-token';

    const response = await apiRequest({
      endpoint: '/api/test',
      method: 'POST',
      body: { safe: true },
      requiresAuth: true,
    });

    expect(response.error).toBeNull();
    expect(response.data).toEqual({ status: 'complete' });
    const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestOptions.credentials).toBe('include');
    expect((requestOptions.headers as Headers).get('X-CSRFToken')).toBe('test-csrf-token');
    expect(JSON.stringify(requestOptions)).not.toContain('access_token');
  });

  it('uses the CSRF token returned by the bootstrap endpoint', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ csrfToken: 'response-csrf-token' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => 'application/json' },
        json: async () => ({ status: 'complete' }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiRequest({
      endpoint: '/auth/login/',
      method: 'POST',
      body: { username: 'clinician', password: 'password' },
      requiresAuth: false,
      retries: 0,
    });

    expect(response.error).toBeNull();
    const requestOptions = fetchMock.mock.calls[1][1] as RequestInit;
    expect((requestOptions.headers as Headers).get('X-CSRFToken')).toBe('response-csrf-token');
  });

  it('returns structured signup validation errors from the API', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      headers: { get: () => 'application/json' },
      json: async () => ({ username: ['A user with that username already exists.'] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    document.cookie = 'csrftoken=test-csrf-token';

    const response = await apiRequest({
      endpoint: '/auth/signup/',
      method: 'POST',
      body: { username: 'taken', email: 'clinician@example.test', password: 'password' },
      requiresAuth: false,
      retries: 0,
    });

    expect(response.statusCode).toBe(400);
    expect(response.error && isValidationError(response.error)).toBe(true);
    expect(response.error?.message).toContain('already exists');
  });

  it('returns the backend login message for invalid credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Invalid credentials' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    document.cookie = 'csrftoken=test-csrf-token';

    const response = await apiRequest({
      endpoint: '/auth/login/',
      method: 'POST',
      body: { username: 'clinician', password: 'wrong-password' },
      requiresAuth: false,
      retries: 0,
    });

    expect(response.statusCode).toBe(401);
    expect(response.error && isAuthError(response.error)).toBe(true);
    expect(response.error?.message).toBe('Invalid credentials');
  });

  it('recovers automatically from a stale CSRF 403 by fetching /auth/csrf/ and retrying once', async () => {
    document.cookie = 'csrftoken=stale-token';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        headers: { get: () => 'application/json' },
        json: async () => ({ error: 'CSRF validation failed', code: 'csrf_failed' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ csrfToken: 'fresh-csrf-token' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => 'application/json' },
        json: async () => ({ message: 'Login successful', user: { username: 'clinician' } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiRequest({
      endpoint: '/auth/login/',
      method: 'POST',
      body: { username: 'clinician', password: 'password' },
      requiresAuth: false,
      retries: 0,
    });

    expect(response.error).toBeNull();
    expect(response.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/auth/csrf/');
    const retryHeaders = (fetchMock.mock.calls[2][1] as RequestInit).headers as Headers;
    expect(retryHeaders.get('X-CSRFToken')).toBe('fresh-csrf-token');
  });
});
