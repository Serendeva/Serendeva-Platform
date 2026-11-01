import type { TryOnRenderResponse } from '@serendeva/types';

/** Signed URLs are held only in memory. */
export type TryOnResult = Pick<TryOnRenderResponse, 'outfitId' | 'previewUrl'> &
  Partial<Pick<TryOnRenderResponse, 'sceneUrl'>>;

/** What asking for a render gives straight back: the picture, or the job that is making it. */
export type TryOnOutcome =
  | { readonly status: 'ready'; readonly result: TryOnResult }
  | { readonly status: 'rendering'; readonly jobId: string };

/** Where a queued render stands. A failure carries wording that is safe to show. */
export type TryOnProgress =
  | { readonly status: 'rendering' }
  | { readonly status: 'ready'; readonly result: TryOnResult }
  | { readonly status: 'failed'; readonly message: string };
