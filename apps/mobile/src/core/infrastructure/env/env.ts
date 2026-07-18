export const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  environment: process.env.EXPO_PUBLIC_ENV ?? 'development',
};
