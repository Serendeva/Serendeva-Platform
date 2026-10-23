// Consumer-private measurements — must never reach logs (SECURITY.md §4.2).
export const BODY_METRIC_FIELDS = [
  'height',
  'weight',
  'chest',
  'waist',
  'hips',
  'shoulderWidth',
  'armLength',
  'inseam',
  'neckCirc',
  'footLength',
  'footWidth',
] as const;

export function getHttpLogRedactPaths(): string[] {
  return [
    'req.headers.authorization',
    'req.headers.cookie',
    'res.headers.set-cookie',
    'req.body.password',
    'req.body.passwordHash',
    'req.body.idToken',
    '*.password',
    '*.token',
    ...BODY_METRIC_FIELDS.map((field) => `req.body.${field}`),
  ];
}
