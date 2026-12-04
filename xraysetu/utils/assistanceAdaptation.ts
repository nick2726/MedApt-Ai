import { AssistanceContext } from '@/types';

export interface AssistanceAdaptationPlan {
  priority: 'urgent' | 'balanced' | 'context' | 'provenance';
  focus: string[];
  rationale: string;
}

/**
 * Maps explicit clinician-selected preferences to presentation emphasis only.
 * It never changes inference, scores, evidence, or the final clinical decision.
 */
export function assistancePlan(context: AssistanceContext): AssistanceAdaptationPlan {
  const focus: string[] = [];
  let priority: AssistanceAdaptationPlan['priority'] = 'balanced';

  if (context.urgency === 'stat' || context.clinicalTask === 'triage') {
    priority = 'urgent';
    focus.push('Review status and quality warnings first', 'Returned finding and score type');
  } else if (context.urgency === 'urgent') {
    priority = 'urgent';
    focus.push('Review status and quality warnings first', 'Returned finding and limitations');
  } else {
    focus.push('Returned finding and score provenance');
  }

  if (context.clinicalTask === 'follow_up') focus.push('Available comparison context');
  if (context.clinicalTask === 'second_opinion') focus.push('Independent clinician review and disagreement recording');
  if (context.clinicalTask === 'teaching' || context.clinicalSetting === 'teaching') {
    priority = 'context';
    focus.push('Expanded explanation and model limitations');
  }
  if (context.clinicalSetting === 'research' || context.evidenceLevel !== 'summary') {
    priority = 'provenance';
    focus.push('Evidence availability and source traceability');
  }
  if (context.explanationDepth === 'detailed') focus.push('Detailed processing notes and unresolved limitations');
  if (context.explanationDepth === 'brief') focus.push('Essential points only');

  const uniqueFocus = Array.from(new Set(focus));
  const rationale = context.urgency === 'stat'
    ? 'Stat urgency brings review status and technical limitations forward; it does not change the underlying analysis.'
    : context.clinicalSetting === 'research'
      ? 'Research setting brings provenance and evidence availability forward; unavailable evidence remains unavailable.'
      : 'The selected context changes presentation emphasis only; it does not change diagnostic inference or clinician authority.';

  return { priority, focus: uniqueFocus, rationale };
}
