'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import useAuth from '@/hooks/useAuth';
import { ArrowRight, Layers, Shield, BarChart3 } from 'lucide-react';
import StructuredData from '@/components/ui/StructuredData';

interface FeatureCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
}

const FeatureCard: React.FC<FeatureCardProps> = ({ title, description, icon }) => (
  <div className="group relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 p-7 shadow-xl shadow-slate-950/20 transition-all duration-300 hover:-translate-y-1 hover:border-cyan-500/50">
    <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 ring-1 ring-cyan-300/20 transition-transform group-hover:scale-105">
      {icon}
    </div>
    <h3 className="mb-2 text-xl font-bold text-slate-100">{title}</h3>
    <p className="text-[15px] leading-7 text-slate-300">{description}</p>
  </div>
);

export default function Home() {
  const { isAuthenticatedUser } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  return (
    <>
      <StructuredData
        type="website"
        name="MedAdapt AI - AI-Powered Clinical Decision Support System"
        description="Enhance diagnostic accuracy and speed with advanced machine learning algorithms designed to assist medical professionals in chest X-ray interpretation."
        customData={{
          offers: {
            "@type": "Offer",
            "price": "0",
            "priceCurrency": "USD",
            "availability": "https://schema.org/InStock"
          },
          applicationCategory: "HealthcareApplication"
        }}
      />
      
      <div className="bg-slate-950 text-slate-100">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-br from-slate-950 via-slate-900 to-[#0b2538] py-20 md:py-28">
          <div className="relative max-w-7xl mx-auto px-4">
            <div className="grid md:grid-cols-2 gap-16 items-center">
              <div className="order-2 md:order-1">
                <p className="eyebrow mb-4">Clinician-centered decision support</p>
                <h1 className="mb-6 max-w-2xl text-4xl font-bold leading-tight tracking-tight text-slate-50 md:text-6xl">
                  AI-Powered Chest X-Ray Analysis
                </h1>
                <p className="mb-8 max-w-xl text-lg leading-8 text-slate-300 md:text-xl animate-fade-in-up delay-200">
                  Review chest X-rays with structured context, explicit uncertainty, and clinician-controlled next steps.
                </p>
                <div className="flex flex-wrap gap-4 animate-fade-in-up delay-400">
                  <Link 
                    href={isAuthenticatedUser ? "/analyze" : "/login"}
                    className="primary-action px-7 py-3.5 focus:ring-2 focus:ring-cyan-300/60"
                    aria-label={isAuthenticatedUser ? "Analyze X-Ray" : "Login to Start"}
                  >
                    {isAuthenticatedUser ? "Analyze X-Ray" : "Login to Start"}
                    <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
                  </Link>
                  <Link 
                    href="/about" 
                    className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800/80 px-7 py-3.5 font-semibold text-slate-100 transition-all hover:border-cyan-400/50 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-300/60"
                    aria-label="Learn More"
                  >
                    Learn More
                  </Link>
                </div>
              </div>
              <div className="order-1 md:order-2 flex justify-center items-center">
                {/* Improved Image Background */}
                <div className="relative rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-cyan-500/20 via-slate-800 to-slate-950 p-3 shadow-2xl shadow-cyan-950/40 transition-transform duration-500 hover:scale-[1.02] md:p-5">
                  <div className="relative overflow-hidden rounded-2xl border border-white/15">
                    <img 
                      src="/ai_image.jpg" 
                      alt="X-Ray Analysis - AI-powered medical illustration" 
                      className="max-w-full h-auto"
                      width={600}
                      height={400} 
                      loading="eager"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section className="border-b border-slate-800/80 bg-slate-900/60 px-4 py-20">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="mb-4 text-3xl font-bold tracking-tight text-slate-50 md:text-4xl" id="features">
                Key Features
              </h2>
              <p className="mx-auto max-w-3xl text-base leading-7 text-slate-300 md:text-lg">
                Our AI-powered system provides essential tools for modern radiology, blending accuracy with efficiency.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
              <FeatureCard
                title="Intelligent Diagnostics"
                description="Leverage a state-of-the-art deep learning model, trained on thousands of expertly labeled chest X-rays, to detect and highlight critical findings with unparalleled precision."
                icon={<Layers className="h-8 w-8 text-teal-600 dark:text-teal-300" />}
              />
              <FeatureCard
                title="Interactive Insights"
                description="Our intuitive interface provides visual cues, such as heatmap overlays and bounding boxes, to pinpoint areas of concern, making complex data easy to interpret."
                icon={<BarChart3 className="h-8 w-8 text-teal-600 dark:text-teal-300" />}
              />
              <FeatureCard
                title="Secure and Reliable"
                description="Built with data privacy and security in mind, our platform adheres to strict clinical guidelines and protocols, ensuring a trustworthy and confidential environment for every analysis."
                icon={<Shield className="h-8 w-8 text-teal-600 dark:text-teal-300" />}
              />
            </div>
          </div>
        </section>

        {/* Call to Action */}
        <section className="bg-slate-950 px-4 py-20">
          <div className="mx-auto max-w-7xl rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-cyan-600 via-blue-700 to-slate-900 p-10 text-center shadow-2xl shadow-cyan-950/30 md:p-16">
            <h2 className="text-3xl md:text-4xl font-extrabold text-white mb-4">
              Ready to revolutionize your workflow? 🚀
            </h2>
            <p className="mx-auto mb-8 max-w-2xl text-lg leading-8 text-blue-50">
              Join the growing number of healthcare professionals using our AI-assisted platform for enhanced diagnostics.
            </p>
            <Link
              href={isAuthenticatedUser ? "/analyze" : "/login"}
              className="inline-block px-10 py-5 bg-white text-blue-600 font-bold rounded-xl shadow-lg hover:shadow-xl transition-all hover:scale-105 focus:outline-none focus:ring-2 focus:ring-white focus:ring-opacity-50"
              aria-label={isAuthenticatedUser ? "Start Analysis" : "Login Now"}
            >
              {isAuthenticatedUser ? "Start Analysis" : "Login Now"}
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}