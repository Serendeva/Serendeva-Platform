import { create } from 'zustand';
import type { NotificationAction } from '../../infrastructure/realtime/events';

export interface InAppNotification {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly action?: NotificationAction;
  /** `error` for something that went wrong (a failed job); `info` otherwise. */
  readonly tone: 'info' | 'error';
}

/** More than this waiting means the oldest is no longer news. */
const MAX_QUEUED = 3;
/** Bound deduplication memory for the current signed-in session. */
const MAX_SEEN = 200;

interface NotificationQueue {
  readonly queue: readonly InAppNotification[];
  readonly seen: ReadonlySet<string>;
}

export const useNotificationQueue = create<NotificationQueue>(() => ({
  queue: [],
  seen: new Set(),
}));

/** Shows a banner. The same id twice (a re-delivered event) shows once. */
export function notify(notification: InAppNotification): void {
  useNotificationQueue.setState(({ queue, seen }) => {
    if (seen.has(notification.id)) return { queue };
    const nextSeen = new Set([...seen, notification.id].slice(-MAX_SEEN));
    return {
      queue: [...queue, notification].slice(-MAX_QUEUED),
      seen: nextSeen,
    };
  });
}

export function dismiss(id: string): void {
  useNotificationQueue.setState(({ queue }) => ({
    queue: queue.filter(n => n.id !== id),
  }));
}

export function clearNotifications(): void {
  useNotificationQueue.setState({ queue: [], seen: new Set() });
}
