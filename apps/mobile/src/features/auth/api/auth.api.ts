import { api } from '../../../core/api/client';

export const authApi = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  register: (data: unknown) => api.post('/auth/register', data),
};
