import { api } from '../../../core/api/client';

export const profileApi = {
  getProfile: () => api.get('/users/me'),
};
