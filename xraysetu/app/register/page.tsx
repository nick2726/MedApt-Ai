'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import RegisterForm from '@/components/ui/RegisterForm';
import useAuth from '@/hooks/useAuth';

export default function RegisterPage() {
  const { isAuthenticatedUser, isLoading } = useAuth();
  const router = useRouter();
  
  // Redirect to analyze page if already authenticated
  useEffect(() => {
    if (!isLoading && isAuthenticatedUser) {
      router.push('/analyze');
    }
  }, [isAuthenticatedUser, isLoading, router]);

  // Show loading state while checking authentication
  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="flex flex-col items-center">
          <div className="h-10 w-10 text-cyan-300">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width={24}
              height={24}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-10 w-10 text-blue-500 animate-spin"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
          </div>
          <p className="mt-4 text-slate-300">Loading...</p>
        </div>
      </div>
    );
  }
  
  // Don't render if user is authenticated (will redirect)
  if (isAuthenticatedUser) {
    return null;
  }

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] flex-col overflow-hidden bg-slate-950 md:flex-row">
      {/* Background image - full screen with gradient overlay */}
      <div className="fixed inset-0 z-0">
        <Image
          src="/background.jpeg"
          alt="Background"
          fill
          priority
          className="object-cover"
          quality={100}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/75 to-slate-950/90"></div>
      </div>
      
      {/* Content container */}
      <div className="relative z-10 flex w-full flex-col md:flex-row">
        {/* Left side - Branding */}
        <div className="md:w-1/2 p-8 flex flex-col justify-center backdrop-blur-[2px]">
          <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-slate-950/55 p-8 shadow-2xl backdrop-blur-md md:p-10">
            <div className="flex items-center space-x-3 mb-6">
              <Image 
                src="/logo3.png" 
                alt="MedAdapt AI Logo"
                width={48} 
                height={48} 
                className="rounded-md"
              />
              <h1 className="text-3xl md:text-4xl font-bold text-white">
                Join MedAdapt AI
              </h1>
            </div>
            <p className="mb-5 text-lg font-semibold text-cyan-200">
              Create your account
            </p>
            <p className="leading-7 text-slate-200">
              Become part of our community of medical professionals using AI-powered tools to improve diagnostic accuracy and patient care.
            </p>
          </div>
        </div>
        
        {/* Right side - Register Form */}
        <div className="md:w-1/2 p-8 flex flex-col justify-center backdrop-blur-[2px]">
          <div className="surface-card mx-auto w-full max-w-md p-7 backdrop-blur-md md:p-9">
            <div className="mb-8">
              <p className="eyebrow mb-2">Create a secure clinician account</p>
              <h2 className="mb-2 text-3xl font-bold tracking-tight text-slate-50">Create an account</h2>
              <p className="text-slate-300">
                Enter your details to register
              </p>
            </div>
            
            <RegisterForm />
            
            <div className="mt-6 text-center">
              <p className="text-sm text-slate-300">
                Already have an account?{" "}
                <Link href="/login" className="font-semibold text-cyan-300 underline-offset-4 hover:text-cyan-200 hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}