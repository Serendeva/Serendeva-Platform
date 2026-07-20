import { api } from '../../../core/api/client';

export const eventsApi = {
  getEvents: () => api.get('/events'),
};
