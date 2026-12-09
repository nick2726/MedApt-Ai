'use client';

import Link from 'next/link';
import { BookOpen, Cpu, FileCheck, Layers, ShieldAlert } from 'lucide-react';
import { ClinicalAlert, StatusBadge } from '@/components/ui/DesignPrimitives';

const ARCHITECTURE_PILLARS = [
  {
    icon: Cpu,
    title: 'Uncertainty-Aware Classification',
    description:
      'Exposes uncalibrated classifier signals alongside Monte Carlo Dropout entropy and deterministic abstention when uncertainty is elevated.',
  },
  {
    icon: Layers,
    title: 'Visual Attribution Overlays',
    description:
      'Displays model-derived Grad-CAM overlays when supported by the loaded model layer graph, alongside explicit spatial limitations.',
  },
  {
    icon: BookOpen,
    title: 'Evidence-Grounded Assistance',
    description:
      'Adapts explanation formatting across four clinician workflow modes while grounding clinical answers in verifiable open-access citations.',
  },
  {
    icon: FileCheck,
    title: 'Human-in-the-Loop Governance',
    description:
      'Records independent clinician reviews and structured disagreements alongside immutable AI outputs in append-only audit chains.',
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6 lg:px-8">
      <section className="space-y-3 border-b border-[var(--border)] pb-8">
        <StatusBadge tone="info">Research Prototype Overview</StatusBadge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">About MedAdapt AI</h1>
        <p className="max-w-3xl text-base leading-7 muted-copy">
          MedAdapt AI is an adaptive clinical decision-support research prototype investigating trustworthy human-AI collaboration in chest radiograph review. It prioritizes scan-quality gating, uncertainty transparency, and verifiable evidence citations while keeping clinicians in full control.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/register" className="primary-action px-4 py-2 text-sm">
            Get Started
          </Link>
          <Link href="/login" className="secondary-action px-4 py-2 text-sm">
            Sign In
          </Link>
        </div>
      </section>

      <section id="documentation" aria-labelledby="about-pillars-title" className="space-y-4">
        <h2 id="about-pillars-title" className="text-xl font-semibold tracking-tight">
          System Capabilities &amp; Safeguards
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          {ARCHITECTURE_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="surface-card p-5">
                <Icon className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold">{pillar.title}</h3>
                <p className="mt-1.5 text-sm leading-6 muted-copy">{pillar.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="privacy" className="surface-card p-6 space-y-2">
        <h2 className="text-base font-semibold">Privacy &amp; Data Handling</h2>
        <p className="text-sm leading-6 muted-copy">
          Uploaded images are sanitized locally (including pure-TypeScript stripping of DICOM group 0x0010 patient tags before browser-to-PNG conversion when uncompressed Explicit VR DICOM files are inspected). Server-side authentication uses HttpOnly cookies with CSRF protection, and access to case records is enforced by authenticated ownership and role policies.
        </p>
      </section>

      <section id="limitations">
        <ClinicalAlert tone="warn" title="Research Limitations & Regulatory Boundary">
          <div className="space-y-1.5">
            <p className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Not a Medical Device:</strong> MedAdapt AI is strictly a research and educational software prototype. It has not received FDA, CE, or CDSCO clinical clearance and must not be used for patient diagnosis, triage, or treatment.
              </span>
            </p>
            <p>
              The bundled classifier outputs uncalibrated screening scores and requires independent clinical interpretation and prospective institutional validation (Phase 5).
            </p>
          </div>
        </ClinicalAlert>
      </section>
    </div>
  );
}
