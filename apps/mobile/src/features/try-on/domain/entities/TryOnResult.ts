/** An avatar wearing an outfit. `previewUrl` is signed and expires, so it is never stored. */
export interface TryOnResult {
  readonly outfitId: string;
  readonly previewUrl: string;
}

/** What asking for a render gives straight back: the picture, or the job that is making it. */
export type TryOnOutcome =
  | { readonly status: 'ready'; readonly result: TryOnResult }
  | { readonly status: 'rendering'; readonly jobId: string };

/** Where a queued render stands. A failure carries wording that is safe to show. */
export type TryOnProgress =
  | { readonly status: 'rendering' }
  | { readonly status: 'ready'; readonly result: TryOnResult }
  | { readonly status: 'failed'; readonly message: string };
