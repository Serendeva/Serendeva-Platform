import { ApiClientError } from '@serendeva/api-client';
import { shouldRetryQuery } from '../../../src/core/infrastructure/cache/queryClient';

const error = (status: number, code = 'ANY'): ApiClientError =>
  new ApiClientError(code, 'x', status);

describe('which failed reads are tried again', () => {
  it('never retries a refusal the server meant, 429 included: asking again extends the wait', () => {
    for (const status of [400, 403, 404, 409, 429]) {
      expect(shouldRetryQuery(0, error(status))).toBe(false);
    }
  });

  it('retries a server fault or a lost connection, twice', () => {
    for (const failure of [error(500), error(503), error(0, 'NETWORK_ERROR')]) {
      expect(shouldRetryQuery(0, failure)).toBe(true);
      expect(shouldRetryQuery(1, failure)).toBe(true);
      expect(shouldRetryQuery(2, failure)).toBe(false);
    }
  });

  it('retries an error that is not from the API, twice', () => {
    expect(shouldRetryQuery(1, new TypeError('boom'))).toBe(true);
    expect(shouldRetryQuery(2, new TypeError('boom'))).toBe(false);
  });
});
