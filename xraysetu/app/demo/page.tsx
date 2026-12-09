'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  BookOpenCheck,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  History,
  Layers,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { ClinicalAlert, StatusBadge } from '@/components/ui/DesignPrimitives';

type DemoScenarioId =
  | 'standard'
  | 'modes'
  | 'quality_rejected'
  | 'abstention'
  | 'rag_citations'
  | 'hitl_disagreement'
  | 'decision_replay'
  | 'evaluation';

const SCENARIOS: Array<{ id: DemoScenarioId; number: string; label: string; tag: string }> = [
  { id: 'standard', number: '01', label: 'Standard Analysis', tag: 'Synthetic Fixture' },
  { id: 'modes', number: '02', label: 'Mode Switching (4 Modes)', tag: 'Synthetic Fixture' },
  { id: 'quality_rejected', number: '03', label: 'Scan-Quality Rejection', tag: 'Synthetic Fixture' },
  { id: 'abstention', number: '04', label: 'High-Entropy Abstention', tag: 'Synthetic Fixture' },
  { id: 'rag_citations', number: '05', label: 'Grounded RAG Citations', tag: 'Synthetic Fixture' },
  { id: 'hitl_disagreement', number: '06', label: 'Clinician Disagreement', tag: 'Synthetic Fixture' },
  { id: 'decision_replay', number: '07', label: 'Decision Replay', tag: 'Synthetic Fixture' },
  { id: 'evaluation', number: '08', label: 'Evaluation Summary', tag: 'Recorded Example' },
];

const MODE_FIXTURES: Record<
  'focused_review' | 'detailed_review' | 'teaching' | 'specialist_review',
  {
    title: string;
    density: string;
    depth: string;
    headline: string;
    bullets: string[];
  }
> = {
  focused_review: {
    title: 'Focused Review',
    density: 'Compact triage layout',
    depth: 'Brief summary',
    headline: 'Positive screening signal (0.784 uncalibrated) — prioritize clinical correlation and follow-up chest exam.',
    bullets: [
      'Signal above 0.50 decision threshold; requires clinician confirmation.',
      'Quality Gate passed; no automated bounding diagnosis is claimed.',
    ],
  },
  detailed_review: {
    title: 'Detailed Review',
    density: 'Full telemetry matrix',
    depth: 'Detailed stochastic & calibration metrics',
    headline: 'Mean MC score 0.784 ± 0.041 (predictive entropy 0.482 nats; boundary margin 0.284).',
    bullets: [
      'Calibration status: unavailable (raw sigmoid cannot be interpreted as clinical probability).',
      'Model provenance: bundled-pneumonia-cnn-v1 (150×150 grayscale input).',
    ],
  },
  teaching: {
    title: 'Teaching',
    density: 'Educational glossary + anatomic checkpoints',
    depth: 'Explanatory breakdown',
    headline: 'Screening score reflects elevated lower-zone opacity weighting relative to baseline training distribution.',
    bullets: [
      'Glossary — Uncalibrated Score: Raw sigmoid output before isotonic or Platt temperature scaling.',
      'Checkpoint — Verify costophrenic angles, cardiac silhouette border, and retrocardiac lucency manually.',
    ],
  },
  specialist_review: {
    title: 'Specialist Review',
    density: 'Guideline & differential emphasis',
    depth: 'Concise evidence-linked differential prompts',
    headline: 'Elevated pneumonia screening score; correlate focal opacity against non-infectious mimics.',
    bullets: [
      'Consider localized edema, atelectasis, or chronic interstitial scarring before antimicrobial initiation.',
      'Evidence-linked context prioritized ahead of introductory terminology.',
    ],
  },
};

const REPLAY_EVENTS = [
  { id: 1, type: 'analysis_created', stage: 'Intake', time: '00:00.00s', note: 'Study normalized (PNG 1024×1024, SHA-256 verified).' },
  { id: 2, type: 'quality_checked', stage: 'Quality Guardian', time: '00:00.04s', note: 'Passed exposure clipping, contrast, and entropy thresholds.' },
  { id: 3, type: 'inference_completed', stage: 'Model + MC Dropout', time: '00:00.29s', note: 'rawScore=0.784, predictiveEntropy=0.482, abstained=false.' },
  { id: 4, type: 'mode_adapted', stage: 'Policy Engine', time: '00:00.30s', note: 'Rendered presentation policy without mutating rawScore.' },
  { id: 5, type: 'rag_retrieved', stage: 'Hybrid RAG', time: '00:00.36s', note: 'Top-3 guideline passages attached with verified doc IDs.' },
  { id: 6, type: 'clinician_reviewed', stage: 'HITL Record', time: '00:01.12s', note: 'Human disagreement note stored separately from AI output.' },
];

export default function DemoPage() {
  const [scenario, setScenario] = useState<DemoScenarioId>('standard');
  const [demoMode, setDemoMode] = useState<'focused_review' | 'detailed_review' | 'teaching' | 'specialist_review'>('focused_review');
  const [insufficientEvidenceSim, setInsufficientEvidenceSim] = useState(false);
  const [agreementState, setAgreementState] = useState<'agree' | 'disagree' | 'uncertain'>('disagree');
  const [clinicianCorrection, setClinicianCorrection] = useState(
    'Suspect focal subsegmental atelectasis rather than acute community-acquired consolidation; correlate clinically.',
  );
  const [expandedReplayId, setExpandedReplayId] = useState<number | null>(null);
  const [judgeSection, setJudgeSection] = useState<'scenarios' | 'brief' | 'roi'>('scenarios');

  // Interactive Business Feasibility & ROI Assumptions (Configurable Projections)
  const [roiCasesPerDay, setRoiCasesPerDay] = useState(250);
  const [roiBaselineMin, setRoiBaselineMin] = useState(4.5);
  const [roiDeltaSec, setRoiDeltaSec] = useState(30);
  const [roiCopilotTurns, setRoiCopilotTurns] = useState(2);
  const [roiCloudMonthlyUsd, setRoiCloudMonthlyUsd] = useState(45);

  const handleResetDemo = () => {
    setScenario('standard');
    setDemoMode('focused_review');
    setInsufficientEvidenceSim(false);
    setAgreementState('disagree');
    setClinicianCorrection(
      'Suspect focal subsegmental atelectasis rather than acute community-acquired consolidation; correlate clinically.',
    );
    setExpandedReplayId(null);
    setJudgeSection('scenarios');
  };

  const monthlyCases = roiCasesPerDay * 30;
  const computePerAnalysisUsd = (2.828 / 3600) * 0.045;
  const externalLlmPerAnalysisUsd = roiCopilotTurns * ((850 / 1000) * 0.00015 + (250 / 1000) * 0.0006);
  const estTotalMonthlyInfraUsd =
    roiCloudMonthlyUsd + monthlyCases * (computePerAnalysisUsd + externalLlmPerAnalysisUsd) + (monthlyCases * 0.08 * 0.023) / 1024;
  const projectedHoursSavedMonthly = Math.max(0, (monthlyCases * roiDeltaSec) / 3600);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Persistent Isolated Demo Banner */}
      <ClinicalAlert
        tone="warn"
        title="Interactive Hackathon Demo · Synthetic Fixtures · Isolated from Live Database"
        action={
          <button type="button" onClick={handleResetDemo} className="secondary-action px-3 py-1.5 text-xs">
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Reset Demo
          </button>
        }
      >
        Every scenario below operates exclusively on isolated client-side synthetic fixtures and recorded benchmark examples. Zero backend records are created or modified.
      </ClinicalAlert>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow mb-1">Guided Research &amp; Judge Walkthrough</p>
          <div className="flex items-center gap-2.5">
            <PlayCircle className="h-7 w-7 text-[var(--primary)]" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">MedAdapt AI Interactive Demo</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setJudgeSection('scenarios')}
            className={judgeSection === 'scenarios' ? 'primary-action px-3 py-1.5 text-xs' : 'secondary-action px-3 py-1.5 text-xs'}
          >
            8 Interactive Scenarios
          </button>
          <button
            type="button"
            onClick={() => setJudgeSection('brief')}
            className={judgeSection === 'brief' ? 'primary-action px-3 py-1.5 text-xs' : 'secondary-action px-3 py-1.5 text-xs'}
          >
            <Layers className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            60-Second Judge Brief
          </button>
          <button
            type="button"
            onClick={() => setJudgeSection('roi')}
            className={judgeSection === 'roi' ? 'primary-action px-3 py-1.5 text-xs' : 'secondary-action px-3 py-1.5 text-xs'}
          >
            <Calculator className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            ROI &amp; Cost Calculator
          </button>
        </div>
      </div>

      {judgeSection === 'brief' && (
        <section className="surface-elevated space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <StatusBadge tone="info">Techgium Judge Showcase · Isolated Public Overview</StatusBadge>
              <h2 className="mt-2 text-xl font-bold">Why MedAdapt AI Is Different in 60 Seconds</h2>
            </div>
            <Link href="/dashboard/analytics" className="secondary-action px-3 py-1.5 text-xs">
              Open Live Benchmark Analytics
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="surface-card p-4 space-y-1.5">
              <strong className="text-sm">1. The Clinical Problem</strong>
              <p className="muted-copy leading-5">
                Conventional imaging AI renders one static output regardless of setting, urgency, or workflow need—obscuring uncertainty and encouraging automation bias.
              </p>
            </div>
            <div className="surface-card p-4 space-y-1.5">
              <strong className="text-sm">2. Context-Adaptive Engine</strong>
              <p className="muted-copy leading-5">
                Deterministic ContextPolicyEngine adapts layout density, glossary depth, and evidence emphasis across 4 modes while guaranteeing raw score and abstention invariance (48/48 tested).
              </p>
            </div>
            <div className="surface-card p-4 space-y-1.5">
              <strong className="text-sm">3. Quality &amp; Uncertainty Gate</strong>
              <p className="muted-copy leading-5">
                Multi-stage Scan Quality Guardian blocks degraded or RGB OOD inputs pre-inference; 12-pass MC Dropout entropy withholds uncertain binary predictions.
              </p>
            </div>
            <div className="surface-card p-4 space-y-1.5">
              <strong className="text-sm">4. Evidence, HITL &amp; Audit</strong>
              <p className="muted-copy leading-5">
                Hybrid BM25 + vector RAG cites verified open-access passages; clinician overrides preserve original AI outputs in SHA-256 hash-chained decision replay logs.
              </p>
            </div>
          </div>
          <ClinicalAlert tone="warn" title="Honest Prototype Scope &amp; Pending Boundaries">
            Bundled pneumonia CNN scores are uncalibrated raw sigmoid values (`preproc-v2.0-gray150-unit`). External patient-level clinical accuracy and prospective multi-clinician study outcomes remain pending real dataset/participant enrollment.
          </ClinicalAlert>
        </section>
      )}

      {judgeSection === 'roi' && (
        <section className="surface-elevated space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <StatusBadge tone="warn">Configurable Feasibility Model · Projections Only</StatusBadge>
              <h2 className="mt-2 text-xl font-bold">Research Infrastructure &amp; Cost-Benefit Calculator</h2>
            </div>
            <span className="text-xs muted-copy">Grounded in measured 2.83s CPU pipeline · Not clinically validated savings</span>
          </div>
          <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
            <label className="surface-card p-3 space-y-1">
              <span className="muted-copy block">Cases / Day</span>
              <input type="number" min={10} max={20000} value={roiCasesPerDay} onChange={(e) => setRoiCasesPerDay(Math.max(1, Number(e.target.value)))} className="field-control w-full" />
            </label>
            <label className="surface-card p-3 space-y-1">
              <span className="muted-copy block">Baseline Review (min)</span>
              <input type="number" step={0.5} min={1} max={30} value={roiBaselineMin} onChange={(e) => setRoiBaselineMin(Math.max(0.5, Number(e.target.value)))} className="field-control w-full" />
            </label>
            <label className="surface-card p-3 space-y-1">
              <span className="muted-copy block">Assumed Time Delta (s)</span>
              <input type="number" min={-120} max={300} value={roiDeltaSec} onChange={(e) => setRoiDeltaSec(Number(e.target.value))} className="field-control w-full" />
            </label>
            <label className="surface-card p-3 space-y-1">
              <span className="muted-copy block">LLM Turns / Case</span>
              <input type="number" min={0} max={10} value={roiCopilotTurns} onChange={(e) => setRoiCopilotTurns(Math.max(0, Number(e.target.value)))} className="field-control w-full" />
            </label>
            <label className="surface-card p-3 space-y-1">
              <span className="muted-copy block">Fixed Host / Mo ($)</span>
              <input type="number" min={0} max={5000} value={roiCloudMonthlyUsd} onChange={(e) => setRoiCloudMonthlyUsd(Math.max(0, Number(e.target.value)))} className="field-control w-full" />
            </label>
          </div>
          <div className="grid gap-4 text-xs tabular-nums sm:grid-cols-4">
            <div className="surface-card p-4">
              <span className="muted-copy block">Monthly Volume</span>
              <strong className="mt-1 block text-lg">{monthlyCases.toLocaleString()} scans</strong>
            </div>
            <div className="surface-card p-4">
              <span className="muted-copy block">Est. Cost / Analysis</span>
              <strong className="mt-1 block text-lg">${(computePerAnalysisUsd + externalLlmPerAnalysisUsd).toFixed(5)}</strong>
              <span className="muted-copy">Local fallback: ${computePerAnalysisUsd.toFixed(5)}</span>
            </div>
            <div className="surface-card p-4">
              <span className="muted-copy block">Est. Monthly Infra</span>
              <strong className="mt-1 block text-lg">${estTotalMonthlyInfraUsd.toFixed(2)} / mo</strong>
            </div>
            <div className="surface-card p-4">
              <span className="muted-copy block">Projected Review Capacity</span>
              <strong className="mt-1 block text-lg">{projectedHoursSavedMonthly.toFixed(1)} hrs / mo</strong>
              <span className="muted-copy">Subject to prospective trial</span>
            </div>
          </div>
        </section>
      )}

      {judgeSection === 'scenarios' && (
      <>

      {/* 8-Scenario Selector Grid */}
      <nav aria-label="Demo scenarios" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {SCENARIOS.map((item) => {
          const active = scenario === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'step' : undefined}
              onClick={() => setScenario(item.id)}
              className={`surface-card flex flex-col justify-between p-3.5 text-left transition-colors ${
                active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'hover:bg-[var(--surface-muted)]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--primary)]">SCENARIO {item.number}</span>
                <StatusBadge tone="neutral">{item.tag}</StatusBadge>
              </div>
              <span className="mt-2 text-sm font-semibold">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Scenario Stage */}
      <section className="surface-elevated p-6" aria-live="polite">
        {scenario === 'standard' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <StatusBadge tone="info">Scenario 01 · Synthetic Fixture</StatusBadge>
                <h2 className="mt-2 text-xl font-bold">Standard Safeguarded Chest X-Ray Screening</h2>
              </div>
              <StatusBadge tone="success">Quality Guardian: Passed</StatusBadge>
            </div>
            <div className="grid gap-4 md:grid-cols-3 tabular-nums">
              <div className="surface-card p-4">
                <span className="text-xs muted-copy">Uncalibrated Classifier Score</span>
                <p className="mt-1 text-2xl font-bold">0.784</p>
                <span className="text-xs muted-copy">scoreType: uncalibrated_model_score</span>
              </div>
              <div className="surface-card p-4">
                <span className="text-xs muted-copy">Predictive Entropy (MC Dropout)</span>
                <p className="mt-1 text-2xl font-bold">0.482 nats</p>
                <span className="text-xs muted-copy">uncertaintyLevel: low · 12 passes</span>
              </div>
              <div className="surface-card p-4">
                <span className="text-xs muted-copy">Abstention Gate</span>
                <p className="mt-1 text-2xl font-bold">Proceed to Review</p>
                <span className="text-xs muted-copy">Human clinician authority required</span>
              </div>
            </div>
            <p className="text-sm leading-6 muted-copy">
              In standard review, the workstation surfaces the uncalibrated CNN signal, confirms image quality passed, preserves spatial attribution limitations, and requires clinician verification before workflow completion.
            </p>
          </div>
        )}

        {scenario === 'modes' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <StatusBadge tone="info">Scenario 02 · Synthetic Fixture</StatusBadge>
                <h2 className="mt-2 text-xl font-bold">Adaptive Assistance Without Prediction Drift</h2>
              </div>
              <StatusBadge tone="success">Invariant Raw Score = 0.784 Across All Modes</StatusBadge>
            </div>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Demo assistance modes">
              {(Object.keys(MODE_FIXTURES) as Array<keyof typeof MODE_FIXTURES>).map((modeKey) => (
                <button
                  key={modeKey}
                  type="button"
                  role="tab"
                  aria-selected={demoMode === modeKey}
                  onClick={() => setDemoMode(modeKey)}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                    demoMode === modeKey
                      ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]'
                      : 'border-[var(--border)]'
                  }`}
                >
                  {MODE_FIXTURES[modeKey].title}
                </button>
              ))}
            </div>

            <div className="surface-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <Sliders className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  {MODE_FIXTURES[demoMode].title} Presentation
                </span>
                <span className="font-mono text-xs muted-copy">
                  {MODE_FIXTURES[demoMode].density} · {MODE_FIXTURES[demoMode].depth}
                </span>
              </div>
              <p className="text-sm font-medium">{MODE_FIXTURES[demoMode].headline}</p>
              <ul className="space-y-2 text-xs muted-copy">
                {MODE_FIXTURES[demoMode].bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {scenario === 'quality_rejected' && (
          <div className="space-y-4">
            <StatusBadge tone="danger">Scenario 03 · Synthetic Fixture</StatusBadge>
            <h2 className="text-xl font-bold">Pre-Inference Scan-Quality Rejection</h2>
            <ClinicalAlert tone="danger" title="Quality Gate Failed — Inference Score Withheld">
              Synthetic input rejected before displaying pathology classification: aspect ratio 3.4:1 exceeds radiograph tolerances and 42% of pixels are saturated white clipping.
            </ClinicalAlert>
            <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-3">
              <div className="surface-card p-3">
                <span className="muted-copy block">Clipping Fraction</span>
                <strong className="text-base text-[var(--status-danger)]">0.42 (Threshold &le; 0.25)</strong>
              </div>
              <div className="surface-card p-3">
                <span className="muted-copy block">Laplacian Sharpness</span>
                <strong className="text-base text-[var(--status-danger)]">11.4 (Below Minimum)</strong>
              </div>
              <div className="surface-card p-3">
                <span className="muted-copy block">Pipeline Status</span>
                <strong className="text-base">quality_failed</strong>
              </div>
            </div>
          </div>
        )}

        {scenario === 'abstention' && (
          <div className="space-y-4">
            <StatusBadge tone="warn">Scenario 04 · Synthetic Fixture</StatusBadge>
            <h2 className="text-xl font-bold">High-Entropy Deterministic Abstention</h2>
            <ClinicalAlert tone="warn" title="Model Abstained (status: indeterminate) — Mandatory Clinician Interpretation">
              12 stochastic MC Dropout passes produced a mean score of 0.514 (boundary margin 0.014, predictive entropy 0.692 nats). Because uncertainty exceeds safety policy bounds, the classifier declines to issue a binary positive/negative label.
            </ClinicalAlert>
            <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-3">
              <div className="surface-card p-3">
                <span className="muted-copy block">MC Mean Score</span>
                <strong className="text-base">0.514 ± 0.148</strong>
              </div>
              <div className="surface-card p-3">
                <span className="muted-copy block">Predictive Entropy</span>
                <strong className="text-base text-[var(--status-warn)]">0.692 nats (High)</strong>
              </div>
              <div className="surface-card p-3">
                <span className="muted-copy block">Abstention Gate</span>
                <strong className="text-base">abstained: true</strong>
              </div>
            </div>
          </div>
        )}

        {scenario === 'rag_citations' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <StatusBadge tone="info">Scenario 05 · Synthetic Fixture</StatusBadge>
                <h2 className="mt-2 text-xl font-bold">Hybrid RAG Citation Grounding &amp; Refusal</h2>
              </div>
              <button
                type="button"
                onClick={() => setInsufficientEvidenceSim((prev) => !prev)}
                className="secondary-action px-3 py-1.5 text-xs"
              >
                {insufficientEvidenceSim ? 'Show Grounded Citations' : 'Simulate Missing-Evidence Query'}
              </button>
            </div>

            {insufficientEvidenceSim ? (
              <ClinicalAlert tone="warn" title="Insufficient Evidence Guardrail Triggered">
                Query: &ldquo;Provide exact pediatric antimicrobial dosing regimen.&rdquo; — Refused cleanly because no retrieved thoracic imaging document in the curated corpus validates weight-based dosing guidelines.
              </ClinicalAlert>
            ) : (
              <div className="space-y-3">
                <div className="surface-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                      <BookOpenCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      [REF-CXR-01] Thoracic Opacity Differential Guidance (Synthetic Fixture Passage)
                    </span>
                    <StatusBadge tone="success">Hybrid Score: 0.91</StatusBadge>
                  </div>
                  <p className="mt-2 text-xs leading-5 muted-copy">
                    &ldquo;Focal airspace opacification on frontal chest radiography requires correlation with clinical fever, leukocytosis, and prior baseline imaging to distinguish acute pneumonia from focal atelectasis or aspiration.&rdquo;
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {scenario === 'hitl_disagreement' && (
          <div className="space-y-4">
            <StatusBadge tone="info">Scenario 06 · Synthetic Fixture</StatusBadge>
            <h2 className="text-xl font-bold">Clinician Disagreement Without Overwriting AI Telemetry</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="surface-card space-y-2 p-4">
                <span className="text-xs font-semibold uppercase tracking-wider muted-copy">Original AI Record (Read-Only)</span>
                <p className="text-sm font-semibold">Score: 0.784 (Uncalibrated Positive Signal)</p>
                <p className="text-xs muted-copy">Preserved verbatim in append-only event log even after human disagreement.</p>
              </div>
              <div className="surface-card space-y-3 p-4">
                <span className="text-xs font-semibold uppercase tracking-wider muted-copy">Simulated Clinician Revision</span>
                <div className="flex flex-wrap gap-2">
                  {(['agree', 'disagree', 'uncertain'] as const).map((state) => (
                    <button
                      key={state}
                      type="button"
                      onClick={() => setAgreementState(state)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold capitalize ${
                        agreementState === state
                          ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]'
                          : 'border-[var(--border)]'
                      }`}
                    >
                      {state}
                    </button>
                  ))}
                </div>
                <textarea
                  aria-label="Simulated clinician correction note"
                  value={clinicianCorrection}
                  onChange={(e) => setClinicianCorrection(e.target.value)}
                  className="field-control min-h-20 w-full text-xs"
                />
                <p className="text-xs muted-copy">
                  Current local demo state: <strong className="capitalize">{agreementState}</strong> (no server write occurs in demo mode).
                </p>
              </div>
            </div>
          </div>
        )}

        {scenario === 'decision_replay' && (
          <div className="space-y-4">
            <StatusBadge tone="info">Scenario 07 · Synthetic Fixture</StatusBadge>
            <h2 className="mt-1 text-xl font-bold">Chronological Decision Replay Timeline</h2>
            <ol className="space-y-2.5">
              {REPLAY_EVENTS.map((ev) => {
                const open = expandedReplayId === ev.id;
                return (
                  <li key={ev.id} className="surface-card p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                        <span className="font-mono text-xs font-semibold">{ev.type}</span>
                        <StatusBadge tone="neutral">{ev.stage}</StatusBadge>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs muted-copy tabular-nums">{ev.time}</span>
                        <button
                          type="button"
                          onClick={() => setExpandedReplayId(open ? null : ev.id)}
                          className="secondary-action px-2.5 py-1 text-xs"
                        >
                          {open ? 'Hide payload' : 'Inspect payload'}
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs muted-copy">{ev.note}</p>
                    {open && (
                      <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 p-2.5 font-mono text-xs">
                        {JSON.stringify({ eventType: ev.type, stage: ev.stage, syntheticFixture: true, note: ev.note }, null, 2)}
                      </pre>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {scenario === 'evaluation' && (
          <div className="space-y-4">
            <StatusBadge tone="neutral">Scenario 08 · Verified Benchmarks &amp; Pending Study Boundaries</StatusBadge>
            <h2 className="text-xl font-bold">Measured Phase 5 Benchmarks &amp; Prospective Boundaries</h2>
            <ClinicalAlert tone="info" title="No Fabricated Clinical Accuracy Claims">
              Technical benchmarks below are measured directly from reproducible CLI suites (`run_phase5_benchmarks`); patient-level clinical AUROC/sensitivity require user-uploaded labelled CSVs, and prospective Human-AI crossover metrics await real clinician participant completion.
            </ClinicalAlert>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="surface-card p-4">
                <div className="flex items-center gap-2 text-xs font-semibold muted-copy">
                  <Sliders className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Adaptive Invariants
                </div>
                <p className="mt-1.5 text-base font-semibold">48 / 48 Passed (100%)</p>
                <p className="mt-1 text-xs muted-copy">Raw score and abstention invariant across 4 modes × 4 settings × 3 case kinds.</p>
              </div>
              <div className="surface-card p-4">
                <div className="flex items-center gap-2 text-xs font-semibold muted-copy">
                  <Activity className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Hybrid RAG Ablation
                </div>
                <p className="mt-1.5 text-base font-semibold">100% Citation Grounding</p>
                <p className="mt-1 text-xs muted-copy">0.0% unsupported claims across 12-query benchmark; sub-25ms CPU retrieval.</p>
              </div>
              <div className="surface-card p-4">
                <div className="flex items-center gap-2 text-xs font-semibold muted-copy">
                  <GitBranch className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  17-Scenario Safety
                </div>
                <p className="mt-1.5 text-base font-semibold">0.0% False Positives</p>
                <p className="mt-1 text-xs muted-copy">Prompt injection, unallowlisted chunks, and fabricated citations blocked deterministically.</p>
              </div>
              <div className="surface-card p-4">
                <div className="flex items-center gap-2 text-xs font-semibold muted-copy">
                  <ClipboardCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Prospective Clinical Study
                </div>
                <p className="mt-1.5 text-base font-semibold">4-Condition Framework Ready</p>
                <p className="mt-1 text-xs muted-copy">Human-AI sensitivity/timing claims remain pending real participant trials.</p>
              </div>
            </div>
          </div>
        )}
      </section>
      </>
      )}

      <div className="flex items-center gap-2 text-xs muted-copy">
        <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--status-warn)]" aria-hidden="true" />
        <span>
          Research &amp; hackathon demonstration only. Non-clinical fixtures do not represent diagnostic sensitivity or specificity.
        </span>
      </div>
    </div>
  );
}
