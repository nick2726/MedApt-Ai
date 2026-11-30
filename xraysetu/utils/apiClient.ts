import { 
  NetworkError, 
  createErrorFromApiResponse,
  formatErrorForLogging
} from './errorHandling';

import { isDemoMode } from '@/lib/config';

export interface ApiRequestConfig {
  endpoint: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: any;
  headers?: Record<string, string>;
  timeout?: number;
  retries?: number;
  requiresAuth?: boolean;
  formData?: boolean;
  signal?: AbortSignal;
  skipRefresh?: boolean;
}

interface ApiResponse<T> {
  data: T | null;
  error: Error | null;
  statusCode: number | null;
  loading: boolean;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

async function ensureCsrfCookie(): Promise<void> {
  if (readCookie('csrftoken')) return;
  await fetch(`${API_BASE_URL}/auth/csrf/`, { credentials: 'include' });
}

export async function apiRequest<T>(config: ApiRequestConfig): Promise<ApiResponse<T>> {
  // First, check if we're in demo mode
  const demoMode = await isDemoMode();
  
  if (demoMode) {
    // Generic API calls must not look like successful clinical responses. Feature
    // services that support demo mode should choose an explicit deterministic adapter.
    const error = new Error('This API request is unavailable in demo mode.');
    return {
      data: null,
      error,
      statusCode: 503,
      loading: false,
    };
  }
  
  const {
    endpoint,
    method = 'GET',
    body,
    headers = {},
    timeout = 10000,
    retries = 2,
    requiresAuth = true,
    formData = false,
    signal,
    skipRefresh = false
  } = config;

  let currentRetry = 0;
  let response = null;
  
  while (currentRetry <= retries) {
    try {
      // Create AbortController for timeout if no signal was provided
      let localAbortController: AbortController | null = null;
      let effectiveSignal = signal;
      
      if (!signal) {
        localAbortController = new AbortController();
        effectiveSignal = localAbortController.signal;
        
        // Setup timeout
        setTimeout(() => {
          if (localAbortController) localAbortController.abort();
        }, timeout);
      }
      
      const effectiveHeaders = new Headers(headers);
      if (method !== 'GET') {
        await ensureCsrfCookie();
        const csrfToken = readCookie('csrftoken');
        if (csrfToken) effectiveHeaders.set('X-CSRFToken', csrfToken);
      }

      // Authentication is cookie-based. The browser sends HttpOnly JWT cookies
      // with credentials; no bearer token is read from JavaScript storage.
      const requestOptions: RequestInit = {
        method,
        headers: effectiveHeaders,
        credentials: 'include',
        signal: effectiveSignal
      };

      // Don't set Content-Type for FormData as it needs to include boundary
      if (!formData && method !== 'GET' && !effectiveHeaders.has('Content-Type')) {
        effectiveHeaders.append('Content-Type', 'application/json');
      }

      // Add body if needed
      if (body && method !== 'GET') {
        requestOptions.body = formData ? body : JSON.stringify(body);
      }

      const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
      console.log(`[API Client] ${method} request to ${url}`);
      
      // Execute the fetch request
      response = await fetch(url, requestOptions);
      
      console.log('[API Client] Response received:', response.status, response.statusText);
      
      // Handle successful response
      if (response.ok) {
        const contentType = response.headers.get('content-type');
        let data;
        
        if (contentType && contentType.includes('application/json')) {
          data = await response.json();
        } else {
          data = await response.text();
        }
        
        return {
          data,
          error: null,
          statusCode: response.status,
          loading: false
        };
      } else {
        // Handle error with status code
        let errorData;
        try {
          errorData = await response.json();
        } catch (e) {
          errorData = { message: 'Unknown error occurred' };
        }
        
        // Create appropriate error based on status code
        const error = createErrorFromApiResponse(response.status, errorData);
        
        // Log the error with our formatter
        console.error('[API Client] Error response:', formatErrorForLogging(error));
        
        // Check if we should retry based on status code
        if (currentRetry < retries && (response.status >= 500 || response.status === 429)) {
          currentRetry++;
          console.log(`[API Client] Retrying (${currentRetry}/${retries}) after error:`, error.message);
          await new Promise(resolve => setTimeout(resolve, 1000 * currentRetry));
          continue;
        }
        
        if (response.status === 401 && requiresAuth && !skipRefresh) {
          const refreshed = await apiRequest({
            endpoint: '/auth/refresh/',
            method: 'POST',
            requiresAuth: false,
            retries: 0,
            skipRefresh: true,
          });
          if (!refreshed.error) {
            return apiRequest({ ...config, retries: 0, skipRefresh: true });
          }
          console.warn('[API Client] Authentication refresh failed');
        }

        return {
          data: null,
          error,
          statusCode: response.status,
          loading: false
        };
      }
    } catch (error) {
      // Handle network errors and aborts
      console.error('[API Client] Network error:', error);
      
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          console.error('[API Client] Request timed out');
          
          if (currentRetry < retries) {
            currentRetry++;
            console.log(`[API Client] Retrying (${currentRetry}/${retries}) after timeout`);
            await new Promise(resolve => setTimeout(resolve, 1000 * currentRetry));
            continue;
          }
          
          return {
            data: null,
            error: new NetworkError('Request timed out.'),
            statusCode: null,
            loading: false
          };
        }
        
        // For other network errors, retry
        if (currentRetry < retries && (
          error.message.includes('Failed to fetch') || 
          error.message.includes('NetworkError') ||
          error.message.includes('network')
        )) {
          currentRetry++;
          console.log(`[API Client] Retrying (${currentRetry}/${retries}) after error:`, error.message);
          await new Promise(resolve => setTimeout(resolve, 1000 * currentRetry));
          continue;
        }
        
        return {
          data: null,
          error: new NetworkError(error.message),
          statusCode: null,
          loading: false
        };
      }
      
      return {
        data: null,
        error: new Error('Unknown error occurred'),
        statusCode: null,
        loading: false
      };
    } finally {
      // Nothing to clean up here as AbortController timers are handled via setTimeout
    }
  }
  
  // This should never happen but TypeScript requires a return
  return {
    data: null,
    error: new Error('Maximum retries exceeded'),
    statusCode: null,
    loading: false
  };
}