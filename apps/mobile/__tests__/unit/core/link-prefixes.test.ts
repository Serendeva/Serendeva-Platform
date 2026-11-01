import { resolveLinkPrefixes } from '../../../src/core/infrastructure/env/env';

describe('resolveLinkPrefixes', () => {
  it('opens the web origin’s verified links and, outside production, the custom scheme', () => {
    expect(
      resolveLinkPrefixes({
        appEnv: 'development',
        webOrigin: 'https://app.example.com',
      }),
    ).toEqual(['https://app.example.com', 'serendeva://']);
    expect(resolveLinkPrefixes({ appEnv: 'staging', webOrigin: null })).toEqual(
      ['serendeva://'],
    );
  });

  it('never opens the custom scheme in production, where the link carries a secret', () => {
    expect(
      resolveLinkPrefixes({
        appEnv: 'production',
        webOrigin: 'https://app.example.com/',
      }),
    ).toEqual(['https://app.example.com']);
  });

  it('opens no link in production until a web host is configured', () => {
    expect(
      resolveLinkPrefixes({ appEnv: 'production', webOrigin: null }),
    ).toEqual([]);
    expect(resolveLinkPrefixes(undefined)).toEqual(['serendeva://']);
    expect(
      resolveLinkPrefixes({
        appEnv: 'production',
        webOrigin: {} as unknown as string,
      }),
    ).toEqual([]);
  });
});
