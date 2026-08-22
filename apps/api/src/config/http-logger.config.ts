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
  ];
}
