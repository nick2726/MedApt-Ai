'use client';

import { Info } from 'lucide-react';

interface RuleBasedAdviceProps {
  result: Record<string, any>;
  className?: string;
}

/**
 * Compatibility component retained for older routes. It intentionally does
 * not provide treatment advice or infer diseases outside the returned output.
 */
export default function RuleBasedAdvice({ className = '' }: RuleBasedAdviceProps) {
  return (
    <div className={`rounded-xl border border-blue-200 bg-blue-50 p-6 dark:border-blue-900 dark:bg-blue-950/30 ${className}`}>
      <div className="flex items-start gap-3">
        <Info className="mt-0.5 h-5 w-5 text-blue-600" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">Clinical correlation required</h3>
          <p className="mt-2 text-sm">
            This application does not provide treatment recommendations. Discuss returned model signals with the responsible clinician and correlate them with the image, history, examination, local protocols, and other available evidence.
          </p>
        </div>
      </div>
    </div>
  );
}
