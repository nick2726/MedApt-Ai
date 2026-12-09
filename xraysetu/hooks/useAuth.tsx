"use client";

import { useState, useEffect, createContext, useContext } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/utils/apiClient';
import { mockLogin, mockRegister } from '@/utils/mockService';
import { isDemoMode } from '@/lib/config';
import {
  getUserFriendlyErrorMessage,
  isValidationError,
} from '@/utils/errorHandling';

export interface User {
  id?: string;
  username?: string;
  email?: string;
  name?: string;
  role?: string;
  is_staff?: boolean;
}

export function hasAdminAccess(user: User | null | undefined): boolean {
  if (!user) return false;
  return Boolean(user.is_staff || user.role === 'admin' || user.role === 'reviewer');
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  isLoading: boolean;
  isAuthenticatedUser: boolean;
  error: string | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const safelyParse = <T,>(json: string | null): T | null => {
    if (!json || json === 'undefined') return null;
    try {
      return JSON.parse(json) as T;
    } catch {
      return null;
    }
  };

  const safelyGet = (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      const val = sessionStorage.getItem(key);
      return val === 'undefined' ? null : val;
    } catch {
      return null;
    }
  };

  const clearClientAuthState = () => {
    try {
      sessionStorage.removeItem('authTokens');
      sessionStorage.removeItem('authToken');
      sessionStorage.removeItem('userData');
    } catch {
      // Storage cleanup is best-effort.
    }
    try {
      localStorage.removeItem('authTokens');
      localStorage.removeItem('authToken');
      localStorage.removeItem('userData');
    } catch {
      // Storage cleanup is best-effort.
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const verifyLiveSession = async () => {
      const demo = isDemoMode();
      const cachedUser = safelyParse<User>(safelyGet('userData'));

      if (demo) {
        if (!cancelled) {
          setUser(cachedUser);
          setLoading(false);
        }
        return;
      }

      if (cachedUser && !cancelled) {
        setUser(cachedUser);
      }

      // Probe HttpOnly cookie session cleanly via /auth/session/ (never emits 401 noise for guests)
      // while also priming a fresh CSRF cookie before login/signup submissions.
      const sessionRes = await apiRequest<{
        authenticated?: boolean;
        hasRefreshSession?: boolean;
        user?: User | null;
        username?: string;
      }>({
        endpoint: '/auth/session/',
        method: 'GET',
        requiresAuth: false,
        retries: 0,
      });

      if (cancelled) return;

      let authenticatedUser: User | null = null;
      if (!sessionRes.error && sessionRes.data) {
        if (sessionRes.data.authenticated && sessionRes.data.user) {
          authenticatedUser = sessionRes.data.user;
        } else if (typeof sessionRes.data.username === 'string' && sessionRes.data.username) {
          // Compatibility for tests mocking direct user payloads
          authenticatedUser = sessionRes.data as User;
        } else if (sessionRes.data.hasRefreshSession) {
          const refreshed = await apiRequest({
            endpoint: '/auth/refresh/',
            method: 'POST',
            requiresAuth: false,
            retries: 0,
            skipRefresh: true,
          });
          if (!refreshed.error && !cancelled) {
            const profile = await apiRequest<User>({
              endpoint: '/auth/profile/',
              method: 'GET',
              requiresAuth: true,
              retries: 0,
              skipRefresh: true,
            });
            if (!profile.error && profile.data) {
              authenticatedUser = profile.data;
            }
          }
        }
      }

      if (cancelled) return;

      if (authenticatedUser) {
        try {
          sessionStorage.setItem('userData', JSON.stringify(authenticatedUser));
        } catch {
          // Storage is optional.
        }
        setUser(authenticatedUser);
      } else if (
        sessionRes.statusCode === 401
        || sessionRes.statusCode === 403
        || (!sessionRes.error && !authenticatedUser)
        || !cachedUser
      ) {
        clearClientAuthState();
        setUser(null);
      }
      setLoading(false);
    };

    void verifyLiveSession();

    const syncFromStorage = () => {
      const cachedUser = safelyParse<User>(safelyGet('userData'));
      setUser(cachedUser);
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (['authToken', 'authTokens', 'userData'].includes(e.key || '')) {
        syncFromStorage();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const login = async (username: string, password: string): Promise<boolean> => {
    setError(null);

    try {
      const useMockAuth = isDemoMode();

      if (useMockAuth) {
        const mockUser = await mockLogin(username, password);
        if (mockUser) {
          sessionStorage.setItem('userData', JSON.stringify(mockUser));
          setUser(mockUser);
          return true;
        }
        setError('Invalid username or password');
        return false;
      }

      const response = await apiRequest<{ user?: User }>({
        endpoint: '/auth/login/',
        method: 'POST',
        body: { username, password },
        requiresAuth: false,
      });

      if (response.error) {
        setError(getUserFriendlyErrorMessage(response.error));
        return false;
      }

      const data = response.data;
      if (data) {
        const authenticatedUser = data.user || (data as User);
        sessionStorage.setItem('userData', JSON.stringify(authenticatedUser));
        setUser(authenticatedUser);
        return true;
      }
      setError('Login failed - no data returned');
      return false;
    } catch (err) {
      setError(
        err instanceof Error
          ? getUserFriendlyErrorMessage(err)
          : 'Network error. Please check your connection and try again.'
      );
      return false;
    } finally {
      /* LoginForm tracks its own submit state without unmounting LoginPage */
    }
  };

  const register = async (username: string, email: string, password: string): Promise<boolean> => {
    setError(null);

    try {
      const useMockAuth = isDemoMode();
      if (useMockAuth) {
        try {
          const mockUser = await mockRegister(username, email, password);
          if (mockUser) {
            sessionStorage.setItem('userData', JSON.stringify(mockUser));
            setUser(mockUser);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem('registrationSuccess', 'true');
              sessionStorage.setItem('registeredEmail', email || '');
            }
            router.push('/login');
            return true;
          }
          setError('Registration failed in mock mode');
          return false;
        } catch (err) {
          if (err instanceof Error && err.message.includes('already exists')) {
            setError(`Username is already taken\nusername: ${err.message}`);
          } else {
            setError((err as Error).message || 'Registration failed in mock mode');
          }
          return false;
        }
      }

      const response = await apiRequest<Record<string, unknown>>({
        endpoint: '/auth/signup/',
        method: 'POST',
        body: { username, email, password },
        requiresAuth: false,
      });

      if (response.error) {
        if (isValidationError(response.error)) {
          const fieldErrors = Object.entries(response.error.fields)
            .map(([field, message]) => `${field}: ${message}`)
            .join('\n');
          const message = getUserFriendlyErrorMessage(response.error);
          setError(fieldErrors ? `${message}\n${fieldErrors}` : message);
        } else {
          setError(getUserFriendlyErrorMessage(response.error));
        }
        return false;
      }

      if (response.data) {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('registrationSuccess', 'true');
          sessionStorage.setItem('registeredEmail', email || '');
        }
        router.push('/login');
        return true;
      }
      setError('Registration failed - no data returned');
      return false;
    } catch (err) {
      setError(
        err instanceof Error
          ? getUserFriendlyErrorMessage(err)
          : 'Network error. Please check your connection and try again.'
      );
      return false;
    } finally {
      /* Registration UI tracks its own pending state cleanly */
    }
  };

  const logout = async (): Promise<void> => {
    try {
      if (!isDemoMode()) {
        await apiRequest({
          endpoint: '/auth/logout/',
          method: 'POST',
          requiresAuth: true,
          retries: 0,
        });
      }
    } finally {
      clearClientAuthState();
      setUser(null);
      router.push('/login');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        isLoading: loading,
        isAuthenticatedUser: !!user,
        error,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default useAuth;
