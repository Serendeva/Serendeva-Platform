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

interface NotificationQueue {
  readonly queue: readonly InAppNotification[];
}

export const useNotificationQueue = create<NotificationQueue>(() => ({
  queue: [],
}));

/** Shows a banner. The same id twice (a re-delivered event) shows once. */
export function notify(notification: InAppNotification): void {
  useNotificationQueue.setState(({ queue }) => {
    if (queue.some(n => n.id === notification.id)) return { queue };
    return { queue: [...queue, notification].slice(-MAX_QUEUED) };
  });
}

export function dismiss(id: string): void {
  useNotificationQueue.setState(({ queue }) => ({
    queue: queue.filter(n => n.id !== id),
  }));
}

export function clearNotifications(): void {
  useNotificationQueue.setState({ queue: [] });
}
