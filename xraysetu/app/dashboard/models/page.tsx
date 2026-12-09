'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cpu, ShieldCheck } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import { apiRequest } from '@/utils/apiClient';

interface ModelSummary {
  model: {
    model_id: string;
    model_name: string;
    architecture: string;
    input_size: number[];
    input_channels: number;
    preprocessing_version: string;
    decision_threshold: number;
    training_provenance_status: string;
    clinical_validation_status: string;
    limitations: string[];
    checksum: {
      verified: boolean;
      sha256: string | null;
      versionTag: string;
      sizeBytes: number;
    };
  };
}

function ModelInfoContent() {
  const [data, setData] = useState<ModelSummary['model'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiRequest<ModelSummary>({
      endpoint: '/api/evaluation/summary',
      method: 'GET',
      requiresAuth: true,
    }).then((res) => {
      setLoading(false);
      if (res.error || !res.data?.model) {
        setError(res.error?.message || 'Unable to load model metadata.');
        return;
      }
      setData(res.data.model);
    });
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-8">
        <SkeletonBlock className="h-12 w-64" />
        <SkeletonBlock className="h-56 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ClinicalAlert tone="warn" role="alert" title="Model provenance unavailable">
          {error}
        </ClinicalAlert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Model Information</h1>
          <p className="mt-1 text-sm muted-copy">
            Active inference artifact provenance, SHA-256 verification, preprocessing contract, and known limitations.
          </p>
        </div>
        <Link href="/diagnostic" className="secondary-action px-3.5 py-2 text-xs">
          System Diagnostics
        </Link>
      </div>

      <section className="surface-card space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold">{data.model_name}</h2>
              <p className="font-mono text-xs muted-copy">{data.model_id}</p>
            </div>
          </div>
          <StatusBadge tone={data.checksum.verified ? 'success' : 'danger'}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Checksum {data.checksum.verified ? 'Verified' : 'Unverified'} ({data.checksum.versionTag})
          </StatusBadge>
        </div>

        <dl className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Architecture</dt>
            <dd className="mt-1 font-medium">{data.architecture}</dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Input Tensor</dt>
            <dd className="mt-1 font-medium tabular-nums">{data.input_size.join('×')} × {data.input_channels}ch</dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Preprocessing Contract</dt>
            <dd className="mt-1 font-mono font-medium">{data.preprocessing_version}</dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Decision Threshold</dt>
            <dd className="mt-1 font-mono font-medium tabular-nums">{data.decision_threshold}</dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Training Provenance</dt>
            <dd className="mt-1 capitalize font-medium">{data.training_provenance_status.replaceAll('_', ' ')}</dd>
          </div>
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
            <dt className="muted-copy">Clinical Validation Status</dt>
            <dd className="mt-1 capitalize font-medium text-[var(--warn)]">{data.clinical_validation_status.replaceAll('_', ' ')}</dd>
          </div>
        </dl>

        <div className="space-y-2 border-t border-[var(--border)] pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider muted-copy">Model Limitations</h3>
          <ul className="list-disc space-y-1 pl-5 text-xs leading-5 muted-copy">
            {data.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

export default function ModelsPage() {
  return (
    <ProtectedRoute>
      <ModelInfoContent />
    </ProtectedRoute>
  );
}
