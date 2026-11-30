import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './apiClient';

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
});
