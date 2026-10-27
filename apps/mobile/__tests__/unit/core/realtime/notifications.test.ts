import { routeForAction } from '../../../../src/core/capabilities/notifications/handlers';
import {
  clearNotifications,
  dismiss,
  notify,
  useNotificationQueue,
} from '../../../../src/core/capabilities/notifications/inAppNotifications';

const queue = () => useNotificationQueue.getState().queue.map(n => n.id);
const make = (id: string) => ({
  id,
  title: id,
  body: id,
  tone: 'info' as const,
});

describe('in-app notification queue', () => {
  beforeEach(() => clearNotifications());

  it('queues in arrival order and dismisses by id', () => {
    notify(make('a'));
    notify(make('b'));
    dismiss('a');
    expect(queue()).toEqual(['b']);
  });

  it('shows a re-delivered event once', () => {
    notify(make('a'));
    notify(make('a'));
    expect(queue()).toEqual(['a']);
  });

  it('keeps only the newest three', () => {
    for (const id of ['a', 'b', 'c', 'd']) notify(make(id));
    expect(queue()).toEqual(['b', 'c', 'd']);
  });
});

describe('notification redelivery after dismissal', () => {
  beforeEach(() => clearNotifications());
  it('does not replay a banner after it was dismissed', () => {
    notify(make('seen'));
    dismiss('seen');
    notify(make('seen'));
    expect(queue()).toEqual([]);
  });
  it('forgets seen ids when the signed-in session is cleared', () => {
    notify(make('seen'));
    clearNotifications();
    notify(make('seen'));
    expect(queue()).toEqual(['seen']);
  });
  it('bounds deduplication memory during a long session', () => {
    for (let id = 0; id < 250; id++) notify(make(String(id)));
    expect(useNotificationQueue.getState().seen.size).toBeLessThanOrEqual(200);
  });
});

describe('routeForAction', () => {
  it('opens a garment, or the avatar', () => {
    expect(routeForAction({ type: 'garment', targetId: 'gar_1' })).toEqual({
      name: 'GarmentDetail',
      params: { garmentId: 'gar_1' },
    });
    expect(routeForAction({ type: 'avatar', targetId: 'av_1' })).toEqual({
      name: 'BodyScanResult',
      params: undefined,
    });
  });

  it('opens the Avatar tab on the outfit that was tried on, and the Outfits tab for suggestions', () => {
    expect(routeForAction({ type: 'outfit', targetId: 'out_1' })).toEqual({
      name: 'Main',
      params: { screen: 'TryOn', params: { outfitId: 'out_1' } },
    });
    expect(routeForAction({ type: 'outfits', targetId: null })).toEqual({
      name: 'Main',
      params: { screen: 'Outfits' },
    });
  });

  it('opens nothing for an action it does not know, or none, or a garment with no id', () => {
    expect(routeForAction({ type: 'size', targetId: 'x' })).toBeNull();
    expect(routeForAction({ type: 'garment', targetId: null })).toBeNull();
    expect(routeForAction(undefined)).toBeNull();
  });
});
