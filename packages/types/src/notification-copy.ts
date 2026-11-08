import { JOB_TYPES } from './contracts';

// The words a person sees when a background job ends, in the app's banner and in a push. One
// table, so the two never say different things. Lock screens are public: no garment names,
// no photos, no measurements, nothing that identifies what is in someone's wardrobe.

export type JobOutcome = 'completed' | 'failed';

export interface JobNotificationCopy {
  /** What the job's entity is, for `action.type`: the app routes by it. */
  readonly entity: string;
  readonly completed: { readonly title: string; readonly body: string };
  readonly failed: { readonly title: string; readonly body: string };
  /**
   * Which outcomes also go out as a push. A finished garment is shown in the app already and a
   * push for every upload would be noise, so a garment only pushes when it fails.
   */
  readonly pushOn: readonly JobOutcome[];
}

export const JOB_NOTIFICATION_COPY: Readonly<Record<string, JobNotificationCopy>> = {
  [JOB_TYPES.GARMENT_PROCESS]: {
    entity: 'garment',
    completed: {
      title: 'Your item is ready',
      body: 'We’ve finished analysing your photo. Tap to see it.',
    },
    failed: {
      title: 'We couldn’t process a photo',
      body: 'Tap to see the item and try again.',
    },
    pushOn: ['failed'],
  },
  [JOB_TYPES.AVATAR_GENERATE]: {
    entity: 'avatar',
    completed: { title: 'Your avatar is ready', body: 'Tap to see it in 3D.' },
    failed: {
      title: 'We couldn’t make your avatar',
      body: 'Tap to try again with new photos.',
    },
    pushOn: ['completed', 'failed'],
  },
  [JOB_TYPES.AVATAR_RENDER_TRY_ON]: {
    entity: 'outfit',
    completed: {
      title: 'Your outfit is on',
      body: 'See it on your avatar in the Avatar tab.',
    },
    failed: {
      title: 'We couldn’t try that outfit on',
      body: 'Open the Avatar tab to try again.',
    },
    pushOn: ['completed', 'failed'],
  },
};

/** Today's suggestions are ready (`outfit:suggested`); pushed, and tapping opens the Outfits tab. */
export const OUTFIT_SUGGESTIONS_COPY = {
  entity: 'outfits',
  title: 'Today’s outfits are ready',
  body: 'Open Séréndeva to see what to wear.',
} as const;
