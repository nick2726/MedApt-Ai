import json

ASSISTANCE_CONTEXT_DEFAULTS = {
    'clinicalSetting': 'outpatient',
    'clinicalTask': 'diagnostic_review',
    'urgency': 'routine',
    'assistanceMode': 'focused_review',
    'explanationDepth': 'standard',
    'evidenceLevel': 'summary',
}
ASSISTANCE_CONTEXT_CHOICES = {
    'clinicalSetting': {'emergency', 'outpatient', 'inpatient', 'teaching', 'research', 'other'},
    'clinicalTask': {'triage', 'diagnostic_review', 'follow_up', 'teaching', 'second_opinion', 'other'},
    'urgency': {'routine', 'urgent', 'stat'},
    'assistanceMode': {
        'quick',
        'evidence',
        'explain',
        'focused_review',
        'detailed_review',
        'teaching',
        'specialist_review',
    },
    'explanationDepth': {'brief', 'standard', 'detailed'},
    'evidenceLevel': {'summary', 'references', 'full'},
}


def parse_assistance_context(data):
    """Parse and strictly validate presentation preferences without changing inference."""
    raw = data.get('assistanceContext')
    if not raw:
        return dict(ASSISTANCE_CONTEXT_DEFAULTS), None
    try:
        context = json.loads(raw) if isinstance(raw, str) else raw
    except (TypeError, ValueError):
        return None, 'assistanceContext must be valid JSON'
    if not isinstance(context, dict):
        return None, 'assistanceContext must be an object'
    normalized = dict(ASSISTANCE_CONTEXT_DEFAULTS)
    for key, allowed in ASSISTANCE_CONTEXT_CHOICES.items():
        value = context.get(key, normalized[key])
        if value not in allowed:
            return None, f'Invalid assistanceContext value for {key}'
        normalized[key] = value
    return normalized, None
