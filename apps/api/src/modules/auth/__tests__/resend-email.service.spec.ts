import { describe, expect, it, vi } from 'vitest';
import { EmailDeliveryError } from '../services/email.service';
import { ResendEmailService } from '../services/resend-email.service';

const CONFIG = { resendApiKey: 're_secret_key_abc', from: 'Séréndeva <no-reply@serendeva.com>' };
const LINK = 'https://app.serendeva.com/verify-email?email=a%40b.com&token=TOKEN_SECRET_123';

type FetchArgs = [input: string | URL | Request, init?: RequestInit];

function makeService(respond: (...args: FetchArgs) => Promise<Response>) {
  const fetchFn = vi.fn(respond);
  const service = new ResendEmailService(CONFIG, fetchFn as unknown as typeof fetch);
  return { fetchFn, service };
}

const ok = (): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify({ id: 'abc' }), { status: 200 }));

/** What the call put on the wire, parsed. */
function sent(fetchFn: ReturnType<typeof makeService>['fetchFn']) {
  const [url, init] = fetchFn.mock.calls[0] as FetchArgs;
  const headers = init?.headers as Record<string, string>;
  const body = JSON.parse(String(init?.body)) as {
    from: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
  };
  return { url, init, headers, body };
}

async function failureOf(promise: Promise<unknown>): Promise<EmailDeliveryError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(EmailDeliveryError);
    return err as EmailDeliveryError;
  }
  throw new Error('test setup failed: the send was expected to fail');
}

describe('ResendEmailService', () => {
  it('posts one JSON message to Resend with the key as a bearer token', async () => {
    const { fetchFn, service } = makeService(ok);
    await service.sendVerificationEmail('a@b.com', LINK);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const { url, init, headers, body } = sent(fetchFn);
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(headers.Authorization).toBe('Bearer re_secret_key_abc');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['User-Agent']).toBeTruthy();
    expect(body.from).toBe(CONFIG.from);
    expect(body.to).toEqual(['a@b.com']);
  });

  it('puts the link in both the HTML and the plain-text part of a verification mail', async () => {
    const { fetchFn, service } = makeService(ok);
    await service.sendVerificationEmail('a@b.com', LINK);
    const { body } = sent(fetchFn);
    expect(body.subject).toContain('Confirm');
    expect(body.text).toContain(LINK);
    expect(body.html).toContain(LINK.replaceAll('&', '&amp;'));
  });

  it('sends the reset link in a password reset mail', async () => {
    const { fetchFn, service } = makeService(ok);
    await service.sendPasswordResetEmail('a@b.com', LINK);
    const { body } = sent(fetchFn);
    expect(body.subject).toContain('Reset');
    expect(body.text).toContain(LINK);
  });

  it('sends the password-changed notice without any link', async () => {
    const { fetchFn, service } = makeService(ok);
    await service.sendPasswordChangedEmail('a@b.com');
    const { body } = sent(fetchFn);
    expect(body.subject).toContain('changed');
    expect(body.html).not.toContain('<a ');
    expect(body.text).not.toMatch(/https?:\/\//);
  });

  it('gives every request a timeout, so a silent provider cannot hold a request forever', async () => {
    const { fetchFn, service } = makeService(ok);
    await service.sendPasswordChangedEmail('a@b.com');
    expect(sent(fetchFn).init?.signal).toBeInstanceOf(AbortSignal);
  });

  describe('when the send fails', () => {
    it('reports the status and Resend error name, and nothing else from the response', async () => {
      const { service } = makeService(async () =>
        Response.json(
          { name: 'validation_error', message: 'The to field a@b.com is invalid', statusCode: 422 },
          { status: 422 },
        ),
      );
      const err = await failureOf(service.sendVerificationEmail('a@b.com', LINK));
      expect(err.message).toBe('Resend rejected the email: HTTP 422 (validation_error)');
    });

    it.each([
      ['an HTML error page', new Response('<html>Bad Gateway a@b.com</html>', { status: 502 })],
      ['an empty body', new Response(null, { status: 500 })],
      ['a JSON body without a name', Response.json({ message: 'a@b.com' }, { status: 429 })],
      [
        'an error name with odd characters',
        Response.json({ name: 'x\ny a@b.com' }, { status: 400 }),
      ],
    ])('keeps the status alone for %s', async (_label, response) => {
      const { service } = makeService(async () => response);
      const err = await failureOf(service.sendPasswordResetEmail('a@b.com', LINK));
      expect(err.message).toMatch(/^Resend rejected the email: HTTP \d{3}$/);
    });

    it.each([
      ['a network error', new TypeError('fetch failed: connect ECONNREFUSED api.resend.com:443')],
      ['a timeout', new DOMException('The operation timed out for a@b.com', 'TimeoutError')],
    ])('hides the details of %s', async (_label, cause) => {
      const { service } = makeService(async () => Promise.reject(cause));
      const err = await failureOf(service.sendVerificationEmail('a@b.com', LINK));
      expect(err.message).toBe(`Resend request failed (${cause.name})`);
    });

    it('never puts the key, the link, the token or the address in the error', async () => {
      const { service } = makeService(async () =>
        Response.json({ name: 'invalid_api_key', message: 're_secret_key_abc' }, { status: 401 }),
      );
      const err = await failureOf(service.sendVerificationEmail('a@b.com', LINK));
      for (const secret of ['re_secret_key_abc', 'TOKEN_SECRET_123', 'a@b.com', 'a%40b.com']) {
        expect(err.message).not.toContain(secret);
        expect(String(err.stack)).not.toContain(secret);
      }
    });
  });
});
