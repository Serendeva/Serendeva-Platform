/**
 * The API base URL the browser calls. One definition, because the API client and the CSP's
 * `connect-src` (src/middleware.ts) must agree on it. Inlined at build time (NEXT_PUBLIC_*).
 */
export const API_URL: string = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
