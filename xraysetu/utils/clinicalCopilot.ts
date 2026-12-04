import { NormalizedAnalysisResult } from '@/types';

export type CopilotResponseKind = 'answered' | 'unavailable' | 'not_supported';

export interface CopilotResponse {
  kind: CopilotResponseKind;
  title: string;
  answer: string;
  details: string[];
}

function response(kind: CopilotResponseKind, title: string, answer: string, details: string[] = []): CopilotResponse {
  return { kind, title, answer, details };
}

function scoreAnswer(result: NormalizedAnalysisResult): CopilotResponse {
  const top = result.topPrediction;
  if (!top) return response('answered', 'Returned score', 'No prediction was returned by the analysis service. This is not evidence of a normal scan.');
  return response(
    'answered',
    'Returned score and provenance',
    `${top.label} was returned with a score of ${(top.confidence * 100).toFixed(1)}%.`,
    [
      `Score type: ${top.scoreType ?? 'not specified'}.`,
      `Calibration: ${top.calibrated ? 'explicitly calibrated' : 'not calibrated'}.`,
      `Source: ${top.source ?? 'not specified'}.`,
    ],
  );
}

export function answerCopilotQuestion(result: NormalizedAnalysisResult, question: string): CopilotResponse {
  const normalized = question.trim().toLocaleLowerCase();
  if (!normalized) return response('not_supported', 'Enter a question', 'Ask about the returned score, provenance, quality status, limitations, or evidence availability.');

  if (/treatment|medication|prescription|dose|manage|management|what should i do|next step/.test(normalized)) {
    return response('not_supported', 'Clinical recommendation unavailable', 'This copilot does not generate treatment or management recommendations. Clinicians must make independent decisions using the complete clinical record.');
  }

  if (/evidence|citation|reference|literature|guideline|source/.test(normalized)) {
    if (result.evidence.status !== 'available' || result.evidence.citations.length === 0) {
      return response('unavailable', 'Evidence is unavailable', result.evidence.message ?? 'No approved traceable evidence provider returned citations.');
    }
    return response(
      'answered',
      'Returned evidence',
      `${result.evidence.citations.length} evidence record(s) were returned for inspection.`,
      result.evidence.citations.map((citation) => citation.title ?? citation.label ?? citation.source ?? 'Traceable evidence record returned.'),
    );
  }

  if (/quality|image quality|technical|warning/.test(normalized)) {
    return response(
      'answered',
      'Technical quality status',
      result.qualityStatus.message,
      [
        `Status: ${result.qualityStatus.status.replace('_', ' ')}.`,
        ...(result.qualityStatus.reasons ?? []),
      ],
    );
  }

  if (/limitation|uncertain|uncertainty|caveat|safe|risk/.test(normalized)) {
    return response('answered', 'Returned limitations', 'These limitations were returned with the analysis and should remain part of review:', result.limitations);
  }

  if (/score|confidence|probability|prediction|finding|result|summary|summarize|model|version|provenance/.test(normalized)) {
    if (/model|version|provenance/.test(normalized) && !/score|confidence|prediction|finding|result|summary|summarize/.test(normalized)) {
      return response('answered', 'Model provenance', `${result.modelName} · ${result.modelVersion}`, result.sourceNotes);
    }
    return scoreAnswer(result);
  }

  return response('not_supported', 'Question outside the grounded scope', 'This copilot answers only from returned analysis fields. Try asking about the score, model provenance, quality status, limitations, or evidence availability.');
}
