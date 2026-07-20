export interface TryOnResult {
  readonly id: string;
  readonly garmentId: string;
  readonly previewUrl?: string;
  readonly status: 'processing' | 'ready' | 'failed';
}
