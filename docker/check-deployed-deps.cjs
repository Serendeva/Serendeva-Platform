// Fails the image build when a package installed in the deployed tree is a different major version from the
// one the package declared. A flattened tree can silently swap one: with node-linker=hoisted, `pnpm deploy`
// kept file-type 21 for the API, which declares file-type 16, and every garment upload returned 500 at runtime
// while the build, the tests and the health check all passed.
//
// Usage: node docker/check-deployed-deps.cjs <deployed-dir>   (a directory holding package.json and node_modules)
'use strict';

const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');

const deployedDir = path.resolve(process.argv[2] ?? '');
const manifestPath = path.join(deployedDir, 'package.json');
if (!process.argv[2] || !existsSync(manifestPath)) {
  console.error('usage: node check-deployed-deps.cjs <deployed-dir with package.json>');
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const dependencies = Object.entries(manifest.dependencies ?? {});
const mismatches = [];

for (const [name, range] of dependencies) {
  // Workspace links and tags such as `latest` or `*` name no major version.
  const declaredMajor = /^[\^~>=v\s]*(\d+)/.exec(range)?.[1];
  if (declaredMajor === undefined) continue;

  // Where Node itself finds a direct dependency of the application root, in a flat or a linked tree alike.
  const installedManifest = path.join(deployedDir, 'node_modules', name, 'package.json');
  if (!existsSync(installedManifest)) {
    mismatches.push(`${name}: declared ${range}, but it is not installed`);
    continue;
  }
  const installedVersion = JSON.parse(readFileSync(installedManifest, 'utf8')).version;
  if (installedVersion.split('.')[0] !== declaredMajor) {
    mismatches.push(`${name}: declared ${range}, installed ${installedVersion}`);
  }
}

if (mismatches.length > 0) {
  console.error('The deployed tree does not match what the package declared:');
  for (const line of mismatches) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`check-deployed-deps: ${dependencies.length} dependencies checked, majors match`);
