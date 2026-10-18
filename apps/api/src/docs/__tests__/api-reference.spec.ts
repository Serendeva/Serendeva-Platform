import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Drift guard for docs/API_REFERENCE.md: every route declared by a controller must have a
 * `### \`METHOD /path\`` heading in the reference, and every heading must correspond to a real
 * route. Static (regex) on purpose, so it runs without booting the app or a database.
 */
const MODULES_DIR = join(__dirname, '..', '..', 'modules');
const REFERENCE = join(__dirname, '..', '..', '..', '..', '..', 'docs', 'API_REFERENCE.md');
const HTTP_METHOD = /@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g;
const CONTROLLER = /@Controller\(\s*(?:'([^']*)')?\s*\)/;

function controllerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return entry === '__tests__' ? [] : controllerFiles(full);
    return entry.endsWith('.controller.ts') ? [full] : [];
  });
}

/** `/users/me/` + `consents/:id` -> `/users/me/consents/:p` (param names do not matter). */
function normalise(prefix: string, path: string): string {
  const joined = `/${prefix}/${path}`.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
  return joined.replace(/:\w+/g, ':p');
}

function routesInCode(): string[] {
  const routes: string[] = [];
  for (const file of controllerFiles(MODULES_DIR)) {
    const source = readFileSync(file, 'utf8');
    const prefix = CONTROLLER.exec(source)?.[1] ?? '';
    for (const match of source.matchAll(HTTP_METHOD)) {
      routes.push(`${match[1]?.toUpperCase()} ${normalise(prefix, match[2] ?? '')}`);
    }
  }
  return routes.sort();
}

function routesInReference(): string[] {
  const doc = readFileSync(REFERENCE, 'utf8');
  const headings = [...doc.matchAll(/^### `([A-Z]+) (\/[^`\s]*)`/gm)];
  return headings.map((m) => `${m[1]} ${normalise('', m[2] ?? '')}`).sort();
}

describe('docs/API_REFERENCE.md', () => {
  const code = routesInCode();
  const documented = routesInReference();

  it('finds the controllers it is supposed to check', () => {
    expect(code.length).toBeGreaterThan(40);
    expect(code).toContain('POST /auth/login');
    expect(code).toContain('GET /health');
  });

  it('documents every route that a controller declares', () => {
    const missing = code.filter((route) => !documented.includes(route));
    expect(missing, `routes missing from docs/API_REFERENCE.md: ${missing.join(', ')}`).toEqual([]);
  });

  it('does not document routes that no controller declares', () => {
    const stale = documented.filter((route) => !code.includes(route));
    expect(stale, `stale headings in docs/API_REFERENCE.md: ${stale.join(', ')}`).toEqual([]);
  });

  it('documents each route exactly once', () => {
    const duplicates = documented.filter((route, i) => documented.indexOf(route) !== i);
    expect(duplicates).toEqual([]);
  });
});
