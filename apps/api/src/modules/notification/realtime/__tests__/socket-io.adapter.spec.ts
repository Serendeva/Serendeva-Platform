import { describe, expect, it } from 'vitest';
import { allowedSocketOrigins, buildSocketServerOptions } from '../socket-io.adapter';

describe('allowedSocketOrigins', () => {
  it('uses the same web and mobile origins as the HTTP CORS config', () => {
    expect(
      allowedSocketOrigins({ WEB_ORIGIN: 'https://app.example', MOBILE_ORIGIN: 'http://m:8081' }),
    ).toEqual(['https://app.example', 'http://m:8081']);
  });

  it('falls back to the local development origins', () => {
    expect(allowedSocketOrigins({})).toEqual(['http://localhost:3000', 'http://localhost:8081']);
  });
});

describe('buildSocketServerOptions', () => {
  const options = buildSocketServerOptions(['https://app.example']);

  it('uses the WebSocket transport only (no long-polling fallback to authenticate separately)', () => {
    expect(options.transports).toEqual(['websocket']);
  });

  it('applies the allowed origins with credentials', () => {
    expect(options.cors).toEqual({ origin: ['https://app.example'], credentials: true });
  });

  it('does not serve the Socket.io client bundle', () => {
    expect(options.serveClient).toBe(false);
  });

  it('keeps inbound messages tiny: clients have no events to send', () => {
    expect(options.maxHttpBufferSize).toBeLessThanOrEqual(1024);
  });

  it('does not pass the cors list by reference (callers cannot mutate the server config)', () => {
    const origins = ['https://a'];
    const built = buildSocketServerOptions(origins);
    origins.push('https://evil');
    expect((built.cors as { origin: string[] }).origin).toEqual(['https://a']);
  });
});
