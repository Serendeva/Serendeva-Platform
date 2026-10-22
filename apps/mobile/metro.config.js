// Expo Metro config, tuned for the pnpm monorepo.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch all files in the monorepo
config.watchFolders = [workspaceRoot];

// 2. Resolve modules from both the app and the workspace root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// 3. Load three as the ES module it is. three 0.186 maps `require` to build/three.cjs, a shim that calls
// process.emitWarning, which React Native's `process` does not have: the app threw "undefined is not a
// function" the moment it started. The bare `three` import (ours and react-three-fiber's) is pointed at
// the module the shim wraps, so there is also only ever one copy of three.
const threeModule = path.join(
  path.dirname(require.resolve('three', { paths: [projectRoot] })),
  'three.module.js',
);
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === 'three'
    ? { type: 'sourceFile', filePath: threeModule }
    : context.resolveRequest(context, moduleName, platform);

module.exports = config;
