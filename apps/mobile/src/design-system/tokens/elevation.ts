import { Platform } from 'react-native';

/** Level 1 — the one soft shadow (`0 10 40 -10 rgba(0,0,0,.08)`), approximated per platform. */
export const elevation1 = Platform.select({
  ios: {
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  default: { elevation: 2 },
});

/** Level 2: dialogs, sheets, toasts and banners (`0 16 48 -12 rgba(0,0,0,.18)`), approximated per platform. */
export const elevation2 = Platform.select({
  ios: {
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  default: { elevation: 8 },
});
