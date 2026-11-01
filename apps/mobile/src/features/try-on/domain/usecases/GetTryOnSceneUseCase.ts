/** Downloads only a scene returned by the authenticated API; signed URLs stay in memory. */
export class GetTryOnSceneUseCase {
  constructor(
    private readonly download: (key: string, url: string) => Promise<string>,
  ) {}

  private sequence = 0;

  execute(url: string): Promise<string> {
    if (new URL(url).protocol !== 'https:')
      throw new Error('Invalid scene URL.');
    // A new request gets a fresh local URI, including after a failed GLTF parse or signed URL.
    return this.download(`scene-${Date.now()}-${this.sequence++}`, url);
  }
}
