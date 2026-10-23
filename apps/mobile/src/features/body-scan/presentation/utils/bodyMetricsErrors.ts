import { describeApiError } from '../../../../core/api/errors';

/** Wording for the measurement codes in API_REFERENCE.md §11. */
const BODY_METRICS_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  CONSENT_REQUIRED: 'Allow the use of your body data to save measurements.',
};

export function describeBodyMetricsError(err: unknown): string {
  return describeApiError(err, BODY_METRICS_ERROR_MESSAGES);
}
