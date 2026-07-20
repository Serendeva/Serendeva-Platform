import { api } from '../../../core/api/client';

export const wardrobeApi = {
  getItems: () => api.get('/wardrobe'),
  addItem: (data: unknown) => api.post('/wardrobe', data),
};
