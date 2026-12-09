import { describe, expect, it } from 'vitest';
import {
  ApiError,
  AuthenticationError,
  ValidationError,
  createErrorFromApiResponse,
  getUserFriendlyErrorMessage,
} from './errorHandling';

describe('createErrorFromApiResponse', () => {
  it('normalizes Django REST Framework field validation errors', () => {
    const error = createErrorFromApiResponse(400, {
      username: ['A user with that username already exists.'],
      email: ['Enter a valid email address.'],
    });

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fields).toEqual({
      username: 'A user with that username already exists.',
      email: 'Enter a valid email address.',
    });
    expect(getUserFriendlyErrorMessage(error)).toContain('username already exists');
  });

  it('supports detail and plain-text error responses', () => {
    const detailError = createErrorFromApiResponse(400, {
      detail: 'The submitted data is invalid.',
    });
    const textError = createErrorFromApiResponse(400, 'The submitted data is invalid.');

    expect(detailError).toBeInstanceOf(ValidationError);
    expect(detailError.message).toBe('The submitted data is invalid.');
    expect(textError).toBeInstanceOf(ValidationError);
    expect((textError as ValidationError).fields).toEqual({
      general: 'The submitted data is invalid.',
    });
  });

  it('does not throw for an empty or malformed validation payload', () => {
    const error = createErrorFromApiResponse(400, undefined);

    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toBe('Please check your input and try again.');
  });

  it('preserves authentication failures and their useful backend message', () => {
    const error = createErrorFromApiResponse(401, {
      detail: 'No active account found with the given credentials',
    });

    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error.message).toBe('No active account found with the given credentials');
    expect(getUserFriendlyErrorMessage(error)).toBe(error.message);
  });

  it('uses a safe message for server failures', () => {
    const error = createErrorFromApiResponse(500, { detail: 'database details' });

    expect(error).toBeInstanceOf(ApiError);
    expect(getUserFriendlyErrorMessage(error)).toBe(
      'The server encountered an error. Please try again later.'
    );
  });

  it('does not render Django HTML error pages in the login form', () => {
    const error = createErrorFromApiResponse(403, '<!DOCTYPE html><html><body>CSRF failed</body></html>');

    expect(getUserFriendlyErrorMessage(error)).toBe(
      'Security check failed. Refresh the page and try again.'
    );
  });

  it('normalizes structured invalidFields from backend vital validation', () => {
    const error = createErrorFromApiResponse(400, {
      status: 'invalid_input',
      error: 'Vital signs failed validation.',
      invalidFields: [
        { field: 'diastolicBP', code: 'inconsistent_pair', message: 'Diastolic pressure cannot exceed systolic pressure.' },
      ],
    });

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fields).toEqual({
      diastolicBP: 'Diastolic pressure cannot exceed systolic pressure.',
    });
    expect(getUserFriendlyErrorMessage(error)).toContain('Diastolic pressure cannot exceed systolic pressure.');
  });
});
