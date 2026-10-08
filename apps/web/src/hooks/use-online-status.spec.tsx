import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useOnlineStatus } from './use-online-status';

function Probe(): React.ReactNode {
  return <p>{useOnlineStatus() ? 'online' : 'offline'}</p>;
}

describe('useOnlineStatus', () => {
  it('assumes online on the server, so server and first client render match', () => {
    expect(renderToStaticMarkup(<Probe />)).toContain('online');
  });
});
