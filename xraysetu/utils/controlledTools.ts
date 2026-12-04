import { NormalizedAnalysisResult } from '@/types';

export type ControlledToolName = 'get_analysis_summary' | 'get_quality_status' | 'get_evidence_status';

export interface ToolProposal {
  tool: ControlledToolName;
  label: string;
  rationale: string;
}

export interface ToolExecutionResult {
  tool: ControlledToolName;
  title: string;
  values: string[];
}

const toolLabels: Record<ControlledToolName, string> = {
  get_analysis_summary: 'Read returned analysis summary',
  get_quality_status: 'Read technical quality status',
  get_evidence_status: 'Read evidence availability',
};

export function proposeControlledTool(question: string): ToolProposal | null {
  const normalized = question.trim().toLocaleLowerCase();
  if (!normalized) return null;
  if (/search|retrieve|external|recommend|prescribe|treatment|finalize|write|change|delete/.test(normalized)) return null;
  if (/evidence|citation|reference|literature|guideline/.test(normalized)) {
    return { tool: 'get_evidence_status', label: toolLabels.get_evidence_status, rationale: 'The question requests returned evidence availability, not external retrieval.' };
  }
  if (/quality|technical|warning|image/.test(normalized)) {
    return { tool: 'get_quality_status', label: toolLabels.get_quality_status, rationale: 'The question requests the returned technical quality state.' };
  }
  if (/summary|summarize|finding|score|prediction|result|model|provenance/.test(normalized)) {
    return { tool: 'get_analysis_summary', label: toolLabels.get_analysis_summary, rationale: 'The question requests fields already present in the normalized analysis result.' };
  }
  return null;
}

export function executeControlledTool(tool: ControlledToolName, result: NormalizedAnalysisResult): ToolExecutionResult {
  switch (tool) {
    case 'get_quality_status':
      return {
        tool,
        title: 'Technical quality status',
        values: [
          `Status: ${result.qualityStatus.status.replace('_', ' ')}.`,
          result.qualityStatus.message,
          ...(result.qualityStatus.reasons ?? []),
        ],
      };
    case 'get_evidence_status':
      return {
        tool,
        title: 'Evidence availability',
        values: result.evidence.status === 'available' && result.evidence.citations.length > 0
          ? [`${result.evidence.citations.length} returned evidence record(s).`]
          : [result.evidence.message ?? 'No approved evidence provider returned citations.'],
      };
    case 'get_analysis_summary':
      return {
        tool,
        title: 'Returned analysis summary',
        values: [
          result.topPrediction ? `${result.topPrediction.label}: ${(result.topPrediction.confidence * 100).toFixed(1)}% (${result.topPrediction.scoreType ?? 'score type unspecified'}).` : 'No prediction was returned.',
          `Model: ${result.modelName} · ${result.modelVersion}.`,
          `Analysis status: ${result.status.replace('_', ' ')}.`,
        ],
      };
  }
}
