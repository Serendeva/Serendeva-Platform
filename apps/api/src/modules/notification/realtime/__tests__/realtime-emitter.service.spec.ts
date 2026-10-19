import { WS_EVENTS } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { RealtimeEmitterService } from '../realtime-emitter.service';
import type { RealtimeGateway } from '../realtime.gateway';

function make() {
  const gateway = { emitToUser: vi.fn() };
  const service = new RealtimeEmitterService(gateway as unknown as RealtimeGateway);
  return { gateway, service };
}

describe('RealtimeEmitterService.emitToUser', () => {
  it("forwards a valid payload to the user's room", () => {
    const { gateway, service } = make();
    const payload = {
      jobId: 'j',
      type: 'garment:process',
      entityId: 'g',
      result: { garmentId: 'g' },
    };
    service.emitToUser('u_1', WS_EVENTS.JOB_COMPLETED, payload);
    expect(gateway.emitToUser).toHaveBeenCalledWith('u_1', 'job:completed', payload);
  });

  it('drops a payload that does not match the event contract instead of sending it', () => {
    const { gateway, service } = make();
    service.emitToUser('u_1', WS_EVENTS.JOB_FAILED, { jobId: 'j' } as never);
    expect(gateway.emitToUser).not.toHaveBeenCalled();
  });

  it('never throws when the socket layer fails: realtime is best effort', () => {
    const { gateway, service } = make();
    gateway.emitToUser.mockImplementation(() => {
      throw new Error('socket layer down');
    });
    const payload = { id: 'n', title: 'T', body: 'B' };
    expect(() => service.emitToUser('u_1', WS_EVENTS.NOTIFICATION, payload)).not.toThrow();
  });

  it('refuses an empty user id (it would broadcast to the room "user:")', () => {
    const { gateway, service } = make();
    service.emitToUser('', WS_EVENTS.NOTIFICATION, { id: 'n', title: 'T', body: 'B' });
    expect(gateway.emitToUser).not.toHaveBeenCalled();
  });
});
