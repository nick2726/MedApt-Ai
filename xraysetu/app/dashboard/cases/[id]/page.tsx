'use client';

import { Suspense, use } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import ClinicalCaseWorkspace from '@/components/workspace/ClinicalCaseWorkspace';

export default function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center text-sm muted-copy">Loading case workspace…</div>}>
        <ClinicalCaseWorkspace analysisId={id} />
      </Suspense>
    </ProtectedRoute>
  );
}
