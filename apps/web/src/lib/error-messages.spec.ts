import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it } from 'vitest';
import { getErrorKind, getErrorMessage } from './error-messages';

const GENERIC = 'Something went wrong on our side. Please try again.';
const UNREACHABLE = "We can't reach Séréndeva right now. Please try again.";

describe('getErrorKind', () => {
  it('is offline only when the query is paused or the browser reports offline', () => {
    const error = new TypeError('Failed to fetch');

    expect(getErrorKind(error, { paused: true, online: true })).toBe('offline');
    expect(getErrorKind(error, { paused: false, online: false })).toBe('offline');
    expect(getErrorKind(null, { paused: true, online: true })).toBe('offline');
  });

  it('does not call a TypeError offline while the browser is online', () => {
    const error = new TypeError('Failed to fetch');

    expect(getErrorKind(error, { paused: false, online: true })).toBe('unreachable');
    expect(getErrorKind(error)).toBe('unreachable');
  });

  it('classifies API errors by code and status', () => {
    expect(getErrorKind(new ApiClientError('UNAUTHORIZED', 'x', 401))).toBe('unauthorized');
    expect(getErrorKind(new ApiClientError('AUTH_TOKEN_EXPIRED', 'x', 401))).toBe('unauthorized');
    expect(getErrorKind(new ApiClientError('GARMENT_NOT_FOUND', 'x', 404))).toBe('notFound');
    expect(getErrorKind(new ApiClientError('INTERNAL_ERROR', 'x', 500))).toBe('server');
    expect(getErrorKind(new ApiClientError('AUTH_INVALID_CREDENTIALS', 'x', 401))).toBe('client');
    expect(getErrorKind(new ApiClientError('VALIDATION_ERROR', 'x', 400))).toBe('client');
  });

  it('treats a non-JSON response or an unknown value as a server problem', () => {
    expect(getErrorKind(new SyntaxError('Unexpected token <'))).toBe('server');
    expect(getErrorKind('boom')).toBe('server');
    expect(getErrorKind(undefined)).toBe('server');
  });
});

describe('getErrorMessage', () => {
  it.each([
    ['AUTH_INVALID_CREDENTIALS', 401, "That email and password don't match. Please try again."],
    ['UNAUTHORIZED', 401, 'Your session has ended. Please sign in again.'],
    ['AUTH_TOKEN_EXPIRED', 401, 'Your session has ended. Please sign in again.'],
    [
      'USER_EMAIL_EXISTS',
      409,
      'An account with this email already exists. Try signing in instead.',
    ],
    ['VALIDATION_ERROR', 400, "Some details don't look right. Please check them and try again."],
    ['GARMENT_NOT_FOUND', 404, "We can't find this piece."],
    ['AVATAR_NOT_FOUND', 404, "You haven't created an avatar yet."],
    ['RATE_LIMITED', 429, 'Too many attempts. Please wait a moment and try again.'],
    ['RATE_LIMIT_EXCEEDED', 429, 'Too many attempts. Please wait a moment and try again.'],
    ['INTERNAL_ERROR', 500, GENERIC],
  ])('maps %s to plain language', (code, status, message) => {
    expect(getErrorMessage(new ApiClientError(code, 'raw server text', status))).toBe(message);
  });

  it('never leaks an unknown code, status, raw message or stack', () => {
    const error = new ApiClientError('SOME_NEW_BACKEND_CODE', 'Prisma P2002 on users.email', 418);

    const message = getErrorMessage(error);

    expect(message).toBe(GENERIC);
    expect(message).not.toContain('SOME_NEW_BACKEND_CODE');
    expect(message).not.toContain('418');
    expect(message).not.toContain('Prisma');
  });

  it('does not resolve a code that is also an Object member', () => {
    expect(getErrorMessage(new ApiClientError('constructor', 'x', 400))).toBe(GENERIC);
  });

  it('never shows the text of a plain Error', () => {
    expect(getErrorMessage(new Error('connect ECONNREFUSED 127.0.0.1:3001'))).toBe(GENERIC);
  });

  it('uses the generic message for a non-JSON response', () => {
    expect(getErrorMessage(new SyntaxError('Unexpected token < in JSON'))).toBe(GENERIC);
  });

  it('says the service is unreachable for a TypeError while online, offline otherwise', () => {
    const error = new TypeError('Failed to fetch');

    expect(getErrorMessage(error, { paused: false, online: true })).toBe(UNREACHABLE);
    expect(getErrorMessage(error, { paused: false, online: false })).toMatch(/offline/i);
    expect(getErrorMessage(null, { paused: true, online: true })).toMatch(/offline/i);
  });
});
