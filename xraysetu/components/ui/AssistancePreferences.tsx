'use client';

import { RotateCcw, Settings2 } from 'lucide-react';
import {
  AssistanceContext,
  ClinicalSetting,
  ClinicalTask,
  Urgency,
  AssistanceMode,
  ExplanationDepth,
  EvidenceLevel,
  DEFAULT_ASSISTANCE_CONTEXT,
} from '@/types';

interface AssistancePreferencesProps {
  value: AssistanceContext;
  onChange: (context: AssistanceContext) => void;
  disabled?: boolean;
  compact?: boolean;
}

type Option<T extends string> = { value: T; label: string; description: string };

const settings: Option<ClinicalSetting>[] = [
  { value: 'emergency', label: 'Emergency', description: 'Prioritize rapid review and urgent signals.' },
  { value: 'outpatient', label: 'Outpatient', description: 'Balance concise findings with clinical context.' },
  { value: 'inpatient', label: 'Inpatient', description: 'Include context useful for ongoing care review.' },
  { value: 'teaching', label: 'Teaching', description: 'Show more explanation and limitations.' },
  { value: 'research', label: 'Research', description: 'Show processing details and evidence availability.' },
  { value: 'other', label: 'Other', description: 'Use a general-purpose presentation.' },
];

const tasks: Option<ClinicalTask>[] = [
  { value: 'triage', label: 'Triage', description: 'Emphasize priority and review status.' },
  { value: 'diagnostic_review', label: 'Diagnostic review', description: 'Review supported findings and limitations.' },
  { value: 'follow_up', label: 'Follow-up', description: 'Focus on what should be compared or reviewed.' },
  { value: 'teaching', label: 'Teaching', description: 'Explain the result and its limits.' },
  { value: 'second_opinion', label: 'Second opinion', description: 'Present the output as an additional viewpoint.' },
  { value: 'other', label: 'Other', description: 'Use a general-purpose task presentation.' },
];

const urgencies: Option<Urgency>[] = [
  { value: 'routine', label: 'Routine', description: 'No urgency preference selected.' },
  { value: 'urgent', label: 'Urgent', description: 'Bring review status and limitations forward.' },
  { value: 'stat', label: 'Stat', description: 'Place priority information first; this does not change the model.' },
];

const modes: Option<AssistanceMode>[] = [
  { value: 'quick', label: 'Quick view', description: 'Short finding, score, priority, and limitations.' },
  { value: 'evidence', label: 'Evidence view', description: 'Show available model evidence and provenance.' },
  { value: 'explain', label: 'Explain view', description: 'Show context, relevance, and limitations in more detail.' },
];

const depths: Option<ExplanationDepth>[] = [
  { value: 'brief', label: 'Brief', description: 'Keep explanations to the essential points.' },
  { value: 'standard', label: 'Standard', description: 'Show a balanced explanation.' },
  { value: 'detailed', label: 'Detailed', description: 'Show expanded processing and limitation details.' },
];

const evidenceLevels: Option<EvidenceLevel>[] = [
  { value: 'summary', label: 'Summary', description: 'Show only evidence availability and key limitations.' },
  { value: 'references', label: 'References', description: 'Show references when the backend supplies them.' },
  { value: 'full', label: 'Full', description: 'Show all supplied evidence metadata; no evidence is invented.' },
];

function SelectField<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const selected = options.find((option) => option.value === value);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-1">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className="w-full rounded-md border border-gray-300 bg-white p-2.5 text-sm dark:border-gray-600 dark:bg-gray-700"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{selected?.description}</p>
    </div>
  );
}

export default function AssistancePreferences({
  value,
  onChange,
  disabled = false,
  compact = false,
}: AssistancePreferencesProps) {
  const update = <K extends keyof AssistanceContext>(key: K, nextValue: AssistanceContext[K]) => {
    onChange({ ...value, [key]: nextValue });
  };

  return (
    <section className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 dark:border-indigo-900 dark:bg-indigo-950/30" aria-labelledby="assistance-preferences-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Settings2 className="mt-0.5 h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <div>
            <h3 id="assistance-preferences-title" className="text-lg font-semibold text-indigo-950 dark:text-indigo-100">
              Assistance preferences
            </h3>
            <p className="mt-1 max-w-3xl text-sm text-indigo-900/80 dark:text-indigo-200/80">
              These settings change how the result is presented. They do not change the underlying model analysis or assume anything about your expertise.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_ASSISTANCE_CONTEXT })}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-md border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-700 dark:text-indigo-200 dark:hover:bg-indigo-900/50"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reset defaults
        </button>
      </div>

      <div className={`mt-5 grid gap-4 ${compact ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
        <SelectField id="clinical-setting" label="Clinical setting" value={value.clinicalSetting} options={settings} onChange={(next) => update('clinicalSetting', next)} disabled={disabled} />
        <SelectField id="clinical-task" label="Clinical task" value={value.clinicalTask} options={tasks} onChange={(next) => update('clinicalTask', next)} disabled={disabled} />
        <SelectField id="urgency" label="Urgency preference" value={value.urgency} options={urgencies} onChange={(next) => update('urgency', next)} disabled={disabled} />
        <SelectField id="assistance-mode" label="Assistance view" value={value.assistanceMode} options={modes} onChange={(next) => update('assistanceMode', next)} disabled={disabled} />
        <SelectField id="explanation-depth" label="Explanation depth" value={value.explanationDepth} options={depths} onChange={(next) => update('explanationDepth', next)} disabled={disabled} />
        <SelectField id="evidence-level" label="Evidence detail" value={value.evidenceLevel} options={evidenceLevels} onChange={(next) => update('evidenceLevel', next)} disabled={disabled} />
      </div>
    </section>
  );
}
