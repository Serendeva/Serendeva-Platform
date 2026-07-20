import { queryClient } from './core/infrastructure/cache/queryClient';

/**
 * App root — wraps the navigation tree with global providers.
 * The actual routing entry is expo-router/entry (package.json main field),
 * which drives the app/ directory. This file exists for the architecture
 * doc's completeness and for future Clean-Architecture bootstrapping needs.
 */
export function App() {
  return null; // Routing is handled by Expo Router (app/ directory)
}
