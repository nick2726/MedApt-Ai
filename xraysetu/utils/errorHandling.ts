/**
 * Error handling utilities for consistent error management across the application.
 *
 * Django REST Framework can return validation errors as field-to-array mappings,
 * while proxies and non-JSON responses may return strings or a `detail` object.
 * These helpers normalize all of those shapes without throwing a second error
 * while handling the original API failure.
 */

// Custom error types
export class ApiError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(message: string, statusCode: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class AuthenticationError extends Error {
  statusCode?: number;
  details?: unknown;

  constructor(message: string, statusCode?: number, details?: unknown) {
    super(message);
    this.name = 'AuthenticationError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends Error {
  fields: Record<string, string>;

  constructor(message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ValidationError';
    this.fields = fields;
  }
}

// Functions to check error types
export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}

export function isAuthError(error: unknown): error is AuthenticationError {
  return error instanceof AuthenticationError;
}

export function isValidationError(error: unknown): error is ValidationError {
  return error instanceof ValidationError;
}

function valueToMessage(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map(valueToMessage).filter(Boolean).join(', ');
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const preferred = record.message ?? record.detail ?? record.error;
    if (preferred !== undefined) return valueToMessage(preferred);

    return Object.entries(record)
      .map(([key, nestedValue]) => {
        const message = valueToMessage(nestedValue);
        return message ? `${key}: ${message}` : '';
      })
      .filter(Boolean)
      .join(', ');
  }

  return '';
}

function responseMessage(data: unknown, fallback: string): string {
  const message = valueToMessage(data);
  // Django may return its full HTML debug page for a CSRF failure. Never put
  // that page into the login form; show an actionable message instead.
  if (/<(?:!doctype|html|body)\b/i.test(message)) return fallback;
  return message || fallback;
}

function validationFields(data: unknown): Record<string, string> {
  if (typeof data === 'string') {
    const message = data.trim();
    return message ? { general: message } : {};
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};

  const fields: Record<string, string> = {};
  const record = data as Record<string, unknown>;
  if (Array.isArray(record.invalidFields)) {
    for (const item of record.invalidFields) {
      if (item && typeof item === 'object') {
        const entry = item as Record<string, unknown>;
        const fieldName = typeof entry.field === 'string' ? entry.field : 'general';
        const message = typeof entry.message === 'string' ? entry.message : '';
        if (message) fields[fieldName] = message;
      }
    }
  }
  for (const [key, value] of Object.entries(record)) {
    if (key === 'message' || key === 'detail' || key === 'error' || key === 'status' || key === 'invalidFields' || key === 'requestId') continue;

    const message = valueToMessage(value);
    if (message) fields[key === 'non_field_errors' ? 'general' : key] = message;
  }

  return fields;
}

// Helper to create appropriate error objects from API responses
export function createErrorFromApiResponse(status: number, data: unknown): Error {
  // Authentication errors must remain distinguishable from validation errors so
  // callers can handle expired sessions and invalid credentials consistently.
  if (status === 401 || status === 403) {
    const fallback = status === 401
      ? 'Invalid username or password.'
      : 'Security check failed. Refresh the page and try again.';
    return new AuthenticationError(responseMessage(data, fallback), status, data);
  }

  // Django REST Framework uses HTTP 400 for serializer validation. 422 is also
  // accepted for APIs or gateways that use the RFC validation status.
  if (status === 422 || status === 400) {
    const fields = validationFields(data);
    const message = responseMessage(
      data,
      Object.keys(fields).length > 0
        ? Object.values(fields)[0]
        : 'Please check your input and try again.'
    );

    return new ValidationError(message, fields);
  }

  if (status >= 500) {
    return new ApiError('The server encountered an error. Please try again later.', status, data);
  }

  return new ApiError(responseMessage(data, 'API request failed.'), status, data);
}

// User-friendly error messages
export function getUserFriendlyErrorMessage(error: Error): string {
  if (isAuthError(error)) {
    return error.message || 'Authentication failed. Please check your credentials and try again.';
  }

  if (isApiError(error)) {
    if (error.statusCode >= 500) {
      return 'The server encountered an error. Please try again later.';
    }
    return error.message || 'An API error occurred.';
  }

  if (isNetworkError(error)) {
    return error.message || 'Network error. Please check your connection and try again.';
  }

  if (isValidationError(error)) {
    const validationError = error as ValidationError;
    const fieldMessages = Object.values(validationError.fields).filter(Boolean);
    return fieldMessages.length > 0
      ? fieldMessages.join(', ')
      : validationError.message || 'Please check your input and try again.';
  }

  return (error as Error).message || 'An unexpected error occurred. Please try again.';
}

// Format error for logging
export function formatErrorForLogging(error: Error): Record<string, unknown> {
  const result: Record<string, unknown> = {
    name: error.name,
    message: error.message,
    stack: error.stack,
  };

  if (isApiError(error)) {
    result.statusCode = error.statusCode;
    result.details = error.details;
  }

  if (isAuthError(error)) {
    result.statusCode = error.statusCode;
    result.details = error.details;
  }

  if (isValidationError(error)) {
    result.fields = error.fields;
  }

  return result;
}
