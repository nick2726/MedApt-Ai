'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpenCheck,
  ClipboardCheck,
  PlayCircle,
  ScanSearch,
  ShieldCheck,
  Sliders,
  UploadCloud,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import StructuredData from '@/components/ui/StructuredData';
import { BiomedicalHeroBackdrop, TissueSectionPattern } from '@/components/ui/BiomedicalBackdrop';

type PreviewModeId = 'focused' | 'detailed' | 'teaching' | 'specialist';

const PREVIEW_MODES: Record<
  PreviewModeId,
  {
    label: string;
    density: string;
    contextNote: string;
    evidenceNote: string;
  }
> = {
  focused: {
    label: 'Focused',
    density: 'Concise view · 2 key cues',
    contextNote: 'Highlights right lower zone focal opacity and passes directly to clinician confirmation.',
    evidenceNote: 'Top 2 matched guideline passages attached.',
  },
  detailed: {
    label: 'Detailed',
    density: 'Expanded view · 4 evidence items',
    contextNote: 'Surfaces MC Dropout uncertainty bounds alongside right basal airspace consolidation cues.',
    evidenceNote: 'Hybrid BM25 + vector citations ranked by provenance.',
  },
  teaching: {
    label: 'Teaching',
    density: 'Guided view · Terminology notes',
    contextNote: 'Explains air bronchograms and silhouette sign framing without altering the screening score.',
    evidenceNote: 'Includes educational differential checklist & glossary.',
  },
  specialist: {
    label: 'Specialist',
    density: 'Technical audit · Full telemetry',
    contextNote: 'Exposes Grad-CAM++ cosine agreement, scan-quality metrics, and hash-chained replay state.',
    evidenceNote: 'Full raw artifact SHA-256 & guardrail trace accessible.',
  },
};

const CAPABILITIES = [
  {
    icon: Sliders,
    title: 'Adaptive Intelligence',
    tag: 'Presentation Layer',
    image: '/images/cap-adaptive-ui.jpg',
    imageAlt: 'Minimalist layered clinical interface panels with precision slider tracks for adaptive density',
    description:
      'Adjusts explanation depth and workspace density to the clinical context without altering underlying model findings.',
  },
  {
    icon: BookOpenCheck,
    title: 'Evidence-Grounded AI',
    tag: 'Hybrid RAG + Guardrails',
    image: '/images/cap-evidence-rag.jpg',
    imageAlt: 'Chest radiograph node connected via verified trace lines to cited clinical literature documents',
    description:
      'Pairs model observations and spatial attribution with traceable, source-cited clinical literature passages.',
  },
  {
    icon: ShieldCheck,
    title: 'Human-AI Collaboration',
    tag: 'Clinician Authority',
    image: '/images/cap-human-ai.jpg',
    imageAlt: 'Radiologist reviewing a chest radiograph at a calm diagnostic hospital workstation',
    description:
      'Preserves immutable AI records alongside independent clinician reviews, structured disagreements, and audit history.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    icon: UploadCloud,
    title: 'Upload a research scan.',
    description: 'Submit a chest radiograph with optional clinical context for automated scan-quality screening.',
  },
  {
    step: '2',
    icon: ScanSearch,
    title: 'Explore AI findings and supporting evidence.',
    description: 'Inspect quality checks, uncertainty bounds, Grad-CAM attribution overlays, and cited literature.',
  },
  {
    step: '3',
    icon: ClipboardCheck,
    title: 'Review and make an independent decision.',
    description: 'Document confirmation, uncertainty, or disagreement under full human clinical authority.',
  },
];

export default function Home() {
  const { isAuthenticatedUser } = useAuth();
  const [previewMode, setPreviewMode] = useState<PreviewModeId>('focused');
  const activePreview = PREVIEW_MODES[previewMode];

  return (
    <>
      <StructuredData
        type="website"
        name="MedAdapt AI — Adaptive Clinical Decision Support"
        description="MedAdapt AI provides context-aware medical imaging assistance with explainable insights, evidence-grounded intelligence and clinician-controlled decisions."
        customData={{
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
          },
          applicationCategory: 'HealthcareApplication',
        }}
      />

      <div className="overflow-x-hidden bg-[var(--background)] text-[var(--foreground)]">
        {/* Hero Section */}
        <section className="relative overflow-hidden">
          <BiomedicalHeroBackdrop />
          <div className="relative z-10 mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] lg:items-center lg:gap-12">
            <div className="min-w-0">
              <p className="eyebrow">Chest Radiography Research Platform</p>
              <h1 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">
                Adaptive AI. Better Clinical Collaboration.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 muted-copy">
                MedAdapt AI provides context-aware medical imaging assistance with explainable insights, evidence-grounded intelligence and clinician-controlled decisions.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href={isAuthenticatedUser ? '/dashboard' : '/register'}
                  className="primary-action min-h-[44px] w-full px-5 py-2.5 text-sm sm:w-auto"
                >
                  Get Started
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/demo"
                  className="secondary-action min-h-[44px] w-full px-5 py-2.5 text-sm sm:w-auto"
                >
                  <PlayCircle className="mr-2 h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
                  Try Interactive Demo
                </Link>
                <Link
                  href="/about"
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md px-3 py-2 text-sm font-medium muted-copy transition-colors hover:text-[var(--foreground)] sm:w-auto"
                >
                  Learn More
                </Link>
              </div>

              <p className="mt-5 text-xs leading-5 muted-copy">
                Research prototype only. Not intended for standalone diagnosis, triage, or autonomous clinical decision-making.
              </p>
            </div>

            {/* Interactive Workspace Preview with Authentic Radiograph Asset */}
            <div className="min-w-0">
              <div className="surface-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5 text-xs muted-copy">
                  <span className="font-medium text-[var(--foreground)]">Clinical Workspace Preview</span>
                  <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px]">
                    Synthetic Fixture
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] sm:items-start">
                  <div className="relative mx-auto aspect-square w-full max-w-[260px] self-start overflow-hidden rounded-md border border-[var(--border)] bg-[#090d16] sm:mx-0 sm:max-w-none">
                    <Image
                      src="/images/hero-cxr-gradcam.jpg"
                      alt="Chest radiograph sample with amber-blue Grad-CAM attention overlay on the right lower lung field"
                      fill
                      priority
                      sizes="(max-width: 640px) 260px, 220px"
                      className="object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-slate-950/85 px-2.5 py-1.5 text-[11px] text-slate-200 backdrop-blur-sm">
                      <span className="truncate">Grad-CAM Attribution</span>
                      <span className="shrink-0 font-mono text-sky-300 tabular-nums">Signal: 0.784</span>
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-col justify-between gap-3 text-xs">
                    <div>
                      <span className="block text-[11px] font-medium muted-copy">
                        Try adaptive mode (score stays invariant)
                      </span>
                      <div
                        className="mt-1.5 grid grid-cols-2 gap-1.5"
                        role="group"
                        aria-label="Preview assistance mode"
                      >
                        {(Object.keys(PREVIEW_MODES) as PreviewModeId[]).map((modeKey) => {
                          const isActive = previewMode === modeKey;
                          return (
                            <button
                              key={modeKey}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() => setPreviewMode(modeKey)}
                              className={`min-h-[36px] rounded-md border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
                                isActive
                                  ? 'border-[var(--brand)] bg-[var(--brand-strong)] text-white'
                                  : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--foreground)] hover:border-[var(--brand)]'
                              }`}
                            >
                              {PREVIEW_MODES[modeKey].label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-medium text-[var(--foreground)]">{activePreview.label} Context</span>
                        <span className="text-[11px] muted-copy">{activePreview.density}</span>
                      </div>
                      <p className="mt-1.5 leading-5 muted-copy">{activePreview.contextNote}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-2.5">
                        <span className="block text-[10px] uppercase tracking-wide muted-copy">Quality Gate</span>
                        <span className="mt-0.5 block font-medium">Checks passed</span>
                      </div>
                      <div className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-2.5">
                        <span className="block text-[10px] uppercase tracking-wide muted-copy">Evidence</span>
                        <span className="mt-0.5 block font-medium">{activePreview.evidenceNote}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section className="relative overflow-hidden border-t border-[var(--border)] bg-[var(--surface-raised)] py-14 sm:py-16">
          <TissueSectionPattern />
          <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <p className="eyebrow">Architecture Pillars</p>
                <h2 className="mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl">Core capabilities</h2>
              </div>
              <p className="max-w-md text-sm muted-copy">
                Built to keep clinicians in command while pairing scan quality screening, explainability, and cited literature.
              </p>
            </div>

            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <article key={cap.title} className="surface-card flex flex-col overflow-hidden">
                    <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden border-b border-[var(--border)] bg-[#090d16]">
                      <Image
                        src={cap.image}
                        alt={cap.imageAlt}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
                        className="object-cover transition-transform duration-300 hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-raised)]">
                          <Icon className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
                        </span>
                        <span className="text-[11px] font-medium muted-copy">{cap.tag}</span>
                      </div>
                      <h3 className="mt-4 text-base font-semibold">{cap.title}</h3>
                      <p className="mt-2 text-sm leading-6 muted-copy">{cap.description}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-[var(--border)] py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <p className="eyebrow">Simple 3-Step Flow</p>
                <h2 className="mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl">How It Works</h2>
              </div>
              <Link
                href="/demo"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--brand)] hover:underline"
              >
                Walk through scenarios in Live Demo
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => {
                const StepIcon = item.icon;
                return (
                  <div key={item.step} className="surface-card flex flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-raised)] font-mono text-xs font-semibold text-[var(--brand)]">
                          {item.step}
                        </span>
                        <StepIcon className="h-4 w-4 muted-copy" aria-hidden="true" />
                      </div>
                      <h3 className="mt-4 text-base font-semibold">{item.title}</h3>
                      <p className="mt-2 text-sm leading-6 muted-copy">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Clean Bottom Quick-Action Bar */}
            <div className="surface-elevated mt-10 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-base font-semibold">Ready to explore MedAdapt AI?</h3>
                <p className="mt-1 text-sm muted-copy">
                  Launch the zero-signup synthetic sandbox or create an account to upload a chest radiograph.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
                <Link href="/demo" className="secondary-action min-h-[44px] w-full px-4 py-2 text-sm sm:w-auto">
                  Explore Live Demo
                </Link>
                <Link
                  href={isAuthenticatedUser ? '/dashboard' : '/register'}
                  className="primary-action min-h-[44px] w-full px-4 py-2 text-sm sm:w-auto"
                >
                  {isAuthenticatedUser ? 'Open Workspace' : 'Create Account'}
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
