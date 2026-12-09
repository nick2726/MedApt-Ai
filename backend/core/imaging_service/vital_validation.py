"""Strict validation for clinician-entered patient context and vital signs.

These bounds reject malformed or obviously impossible input. They are input
validation limits, not diagnostic thresholds or clinical recommendations.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone as dt_timezone

from dateutil.relativedelta import relativedelta


class VitalValidationError(ValueError):
    """Structured, safe validation error for request-level vital input."""

    def __init__(self, invalid_fields):
        self.invalid_fields = invalid_fields
        super().__init__('Vital signs failed validation.')


def _invalid(field, code, message):
    return {'field': field, 'code': code, 'message': message}


def _value(data, key, default):
    marker = object()
    value = data.get(key, marker)
    if value is marker:
        return default, False
    if value is None or (isinstance(value, str) and not value.strip()):
        raise VitalValidationError([_invalid(key, 'invalid_value', f'{key} must not be empty.')])
    return value, True


def _number(data, key, default, minimum, maximum, integer=False):
    value, supplied = _value(data, key, default)
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        raise VitalValidationError([_invalid(key, 'invalid_number', f'{key} must be numeric.')]) from None
    if not math.isfinite(parsed):
        raise VitalValidationError([_invalid(key, 'non_finite', f'{key} must be finite.')])
    if integer and not parsed.is_integer():
        raise VitalValidationError([_invalid(key, 'not_an_integer', f'{key} must be a whole number.')])
    if parsed < minimum or parsed > maximum:
        raise VitalValidationError([_invalid(key, 'out_of_range', f'{key} is outside the accepted input range.')])
    return int(parsed) if integer else parsed


def _boolean(data, key, default):
    value, supplied = _value(data, key, default)
    if not supplied:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {'true', '1'}:
            return True
        if normalized in {'false', '0'}:
            return False
    raise VitalValidationError([_invalid(key, 'invalid_boolean', f'{key} must be true or false.')])


def _parse_birthdate(data):
    value, supplied = _value(data, 'birthdate', None)
    if not supplied:
        raise VitalValidationError([_invalid('birthdate', 'required', 'Birthdate is required.')])
    text = str(value).strip()
    parsed_date = None
    try:
        parsed_date = datetime.fromisoformat(text.replace('Z', '+00:00')).date()
    except ValueError:
        try:
            parsed_date = datetime.strptime(text, '%m/%d/%Y').date()
        except ValueError:
            raise VitalValidationError([
                _invalid('birthdate', 'invalid_format', 'Use YYYY-MM-DD or MM/DD/YYYY.')
            ]) from None

    today = datetime.now(dt_timezone.utc).date()
    if parsed_date > today:
        raise VitalValidationError([_invalid('birthdate', 'future_date', 'Birthdate cannot be in the future.')])
    age = relativedelta(today, parsed_date).years
    if age < 0 or age > 120:
        raise VitalValidationError([_invalid('birthdate', 'out_of_range', 'Birthdate implies an unsupported age.')])
    return age


def _gender(data):
    value, supplied = _value(data, 'gender', 'unspecified')
    if not supplied:
        return 'unspecified'
    if not isinstance(value, str):
        raise VitalValidationError([_invalid('gender', 'invalid_value', 'gender must be a string.')])
    normalized = value.strip().lower()
    aliases = {'m': 'male', 'f': 'female'}
    normalized = aliases.get(normalized, normalized)
    if normalized not in {'male', 'female', 'other', 'unspecified'}:
        raise VitalValidationError([_invalid('gender', 'invalid_value', 'gender must be male, female, other, or unspecified.')])
    return normalized


def validate_vitals(data, flags=None):
    """Return validated ``(age, vitals)`` or raise VitalValidationError."""
    flags = flags or {}
    age = _parse_birthdate(data)
    systolic = _number(data, 'systolicBP', 120, 50, 300, integer=True)
    diastolic = _number(data, 'diastolicBP', 80, 20, 200, integer=True)
    if diastolic > systolic:
        raise VitalValidationError([
            _invalid('diastolicBP', 'inconsistent_pair', 'Diastolic pressure cannot exceed systolic pressure.')
        ])
    temperature = _number(data, 'temperature', 37.0, 25, 45)
    heart_rate = _number(data, 'heartRate', 75, 20, 250, integer=True)
    has_cough = _boolean(data, 'hasCough', bool(flags.get('has_cough', False)))
    has_headache = _boolean(data, 'hasHeadaches', bool(flags.get('has_headache', False)))
    can_smell = _boolean(data, 'canSmellTaste', bool(flags.get('can_smell', True)))
    gender = _gender(data)
    return age, {
        'systolic_pressure': systolic,
        'diastolic_pressure': diastolic,
        'temperature': temperature,
        'heart_rate': heart_rate,
        'has_cough': has_cough,
        'has_headache': has_headache,
        'can_smell': can_smell,
        'age': float(age),
        'gender': gender,
    }
