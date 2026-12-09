'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { User, LogIn, CheckCircle } from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import { getApiBaseUrl } from '@/lib/config';

const LoginForm = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const submittingRef = useRef(false);
  const router = useRouter();
  const { login, error } = useAuth();

  // Check for registration success message in session storage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const registrationSuccessful = sessionStorage.getItem('registrationSuccess') === 'true';
      const email = sessionStorage.getItem('registeredEmail') || '';
      
      if (registrationSuccessful) {
        setRegistrationSuccess(true);
        setRegisteredEmail(email);
        
        // Set username if email is provided
        if (email.includes('@')) {
          const usernameFromEmail = email.split('@')[0];
          setUsername(usernameFromEmail);
        }
        
        // Clear success message from session storage
        sessionStorage.removeItem('registrationSuccess');
        sessionStorage.removeItem('registeredEmail');
        
        // Auto-hide success message after 8 seconds
        const timeoutId = setTimeout(() => {
          setRegistrationSuccess(false);
        }, 8000);
        
        return () => clearTimeout(timeoutId);
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isLoading) return;
    submittingRef.current = true;
    setIsLoading(true);

    try {
      const success = await login(username, password);

      if (success) {
        router.push('/dashboard');
      }
    } catch (err) {
      console.error('Login error:', err);
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    window.location.assign(`${getApiBaseUrl()}/auth/google/start/`);
  };

  return (
    <div className="w-full max-w-md">
      {registrationSuccess && (
        <div className="mb-6 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md flex items-start">
          <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0 mr-3 mt-0.5" />
          <div>
            <p className="text-sm text-green-700 dark:text-green-300 font-medium">
              Registration successful!
            </p>
            <p className="text-sm text-green-600 dark:text-green-400 mt-1">
              Your account has been created{registeredEmail ? ` for ${registeredEmail}` : ''}. Please sign in with your credentials.
            </p>
          </div>
        </div>
      )}
      
      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <div className="mb-1">
            <label 
              htmlFor="username" 
              className="mb-2 block text-sm font-semibold text-slate-200"
            >
              Username
            </label>
            <div className="relative rounded-md shadow-sm">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <User className="h-5 w-5 text-slate-400" />
              </div>
              <input
                id="username"
                name="username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={`field-control block pl-10 ${error ? 'border-red-400' : ''}`}
              />
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1">
            <label 
              htmlFor="password" 
              className="mb-2 block text-sm font-semibold text-slate-200"
            >
              Password
            </label>
            <div className="relative rounded-md shadow-sm">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <input
                id="password"
                name="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`field-control block pl-10 ${error ? 'border-red-400' : ''}`}
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-800/80 bg-red-950/35 p-4">
            <p className="text-sm text-red-200">{error}</p>
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={isLoading}
            className="primary-action w-full disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isLoading ? (
              <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <LogIn className="h-5 w-5 mr-2" />
            )}
            {isLoading ? 'Logging in...' : 'Sign in'}
          </button>
        </div>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-gray-700" />
        <span>or</span>
        <span className="h-px flex-1 bg-gray-700" />
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={isLoading}
        className="w-full rounded-md border border-gray-600 bg-white px-4 py-3 font-medium text-gray-800 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
      >
        Continue with Google
      </button>
    </div>
  );
};

export default LoginForm;