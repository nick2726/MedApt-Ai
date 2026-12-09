'use client';

import { Suspense } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import ClinicalCaseWorkspace from '@/components/workspace/ClinicalCaseWorkspace';

export default function ResultPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center text-sm muted-copy">Loading analysis…</div>}>
        <ClinicalCaseWorkspace />
      </Suspense>
    </ProtectedRoute>
  );
}
