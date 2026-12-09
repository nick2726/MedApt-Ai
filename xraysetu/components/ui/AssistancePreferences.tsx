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
  { value: 'focused_review', label: 'Focused review', description: 'Concise findings, essential warnings, key uncertainty, and review items.' },
  { value: 'detailed_review', label: 'Detailed review', description: 'Expanded provenance, attribution details, evidence, and differentials.' },
  { value: 'teaching', label: 'Teaching mode', description: 'Terminology definitions, anatomy concepts, methodology, and caveats.' },
  { value: 'specialist_review', label: 'Specialist review', description: 'Full technical telemetry, evidence scores, review history, and disputes.' },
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
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-slate-200">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className="field-control appearance-none p-2.5 text-sm text-slate-100"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p className="mt-2 text-xs leading-5 text-slate-300">{selected?.description}</p>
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
    <section className="surface-card border-cyan-900/70 bg-cyan-950/20 p-5" aria-labelledby="assistance-preferences-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Settings2 className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <div>
            <h3 id="assistance-preferences-title" className="text-lg font-semibold text-slate-100">
              Assistance preferences
            </h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">
              These settings change how the result is presented. They do not change the underlying model analysis or assume anything about your expertise.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_ASSISTANCE_CONTEXT })}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-xl border border-cyan-700/70 px-3 py-2 text-sm font-semibold text-cyan-200 transition-colors hover:bg-cyan-900/40 disabled:cursor-not-allowed disabled:opacity-50"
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
