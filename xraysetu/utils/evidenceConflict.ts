import {
  EvidenceCitation,
  EvidenceConflictAssessment,
  EvidenceRelation,
  NormalizedAnalysisResult,
  Prediction,
} from '@/types';

function normalizeLabel(value: unknown): string {
  return (typeof value === 'string' ? value : '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function citationFinding(citation: EvidenceCitation): string {
  const candidate = citation.findingLabel ?? citation.finding ?? citation.label;
  return typeof candidate === 'string' ? candidate : '';
}

function relationOf(citation: EvidenceCitation): EvidenceRelation {
  return citation.relation === 'supports' || citation.relation === 'contradicts' || citation.relation === 'neutral'
    ? citation.relation
    : 'unknown';
}

function sourceOf(citation: EvidenceCitation): string {
  const candidate = citation.source ?? citation.title;
  return typeof candidate === 'string' && candidate.trim() ? candidate : 'Returned evidence record';
}

function assessmentForFinding(finding: Prediction, citations: EvidenceCitation[], index: number): EvidenceConflictAssessment {
  const linked = citations.filter((citation) => normalizeLabel(citationFinding(citation)) === normalizeLabel(finding.label));
  const relations = new Set(linked.map(relationOf));
  const sources = Array.from(new Set(linked.map(sourceOf)));

  if (relations.has('supports') && relations.has('contradicts')) {
    return {
      id: `conflict-${index}-${finding.label}`,
      findingLabel: finding.label,
      status: 'conflict',
      summary: 'Returned evidence contains both explicit support and explicit contradiction for this finding.',
      sources,
      citations: linked,
    };
  }

  if (relations.has('contradicts')) {
    return {
      id: `contradiction-${index}-${finding.label}`,
      findingLabel: finding.label,
      status: 'conflict',
      summary: 'Returned evidence explicitly contradicts this finding.',
      sources,
      citations: linked,
    };
  }

  if (relations.has('supports')) {
    return {
      id: `support-${index}-${finding.label}`,
      findingLabel: finding.label,
      status: 'support',
      summary: 'Returned evidence explicitly supports this finding.',
      sources,
      citations: linked,
    };
  }

  return {
    id: `not-assessable-${index}-${finding.label}`,
    findingLabel: finding.label,
    status: 'not_assessable',
    summary: linked.length
      ? 'Evidence was returned, but it did not include an explicit support or contradiction relation.'
      : 'No finding-linked evidence with an explicit support or contradiction relation was returned.',
    sources,
    citations: linked,
  };
}

/**
 * Creates a conservative, explainable assessment from returned data only.
 * The engine never infers clinical contradiction from score magnitudes,
 * labels, or citation text; a provider must return the finding link and
 * explicit relation for an assessment to be actionable.
 */
export function assessEvidenceConflicts(result: Pick<NormalizedAnalysisResult, 'predictions' | 'clinicalHeuristicPredictions' | 'evidence'>): EvidenceConflictAssessment[] {
  const findings = [...result.predictions, ...result.clinicalHeuristicPredictions];
  const citations = result.evidence.status === 'available' ? result.evidence.citations : [];
  return findings.map((finding, index) => assessmentForFinding(finding, citations, index));
}

export function conflictSummary(assessments: EvidenceConflictAssessment[]) {
  return assessments.reduce(
    (summary, assessment) => {
      summary[assessment.status] += 1;
      return summary;
    },
    { conflict: 0, support: 0, not_assessable: 0 },
  );
}
