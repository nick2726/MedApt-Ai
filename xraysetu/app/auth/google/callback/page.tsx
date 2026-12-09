'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/utils/apiClient';
import { getUserFriendlyErrorMessage } from '@/utils/errorHandling';

export default function GoogleCallbackPage() {
  const [message, setMessage] = useState('Completing Google sign-in…');

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      const status = new URLSearchParams(window.location.search).get('status');
      if (status === 'not_configured') {
        setMessage('Google sign-in is not configured on this server yet.');
        return;
      }
      if (status !== 'success') {
        setMessage('Google sign-in was cancelled or could not be completed.');
        return;
      }

      const response = await apiRequest<Record<string, unknown>>({
        endpoint: '/auth/profile/',
        method: 'GET',
        requiresAuth: true,
      });

      if (cancelled) return;

      if (response.error || !response.data) {
        setMessage(
          response.error
            ? getUserFriendlyErrorMessage(response.error)
            : 'Google sign-in completed, but the account session could not be loaded.'
        );
        return;
      }

      try {
        sessionStorage.setItem('userData', JSON.stringify(response.data));
      } catch {
        setMessage('Google sign-in completed, but browser storage is unavailable.');
        return;
      }

      // A full navigation lets AuthProvider read the newly established cookie
      // session on its initial mount.
      window.location.assign('/dashboard');
    };

    void completeSignIn();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 px-6 text-white">
      <div className="w-full max-w-md rounded-xl bg-slate-900 p-8 text-center shadow-xl">
        <h1 className="text-2xl font-semibold">Google sign-in</h1>
        <p className="mt-4 text-slate-300">{message}</p>
        {message !== 'Completing Google sign-in…' && (
          <a
            href="/login"
            className="mt-6 inline-block rounded-md bg-blue-600 px-4 py-2 font-medium hover:bg-blue-500"
          >
            Return to sign in
          </a>
        )}
      </div>
    </main>
  );
}
