import type { AvatarStatus } from './enums';

// Cross-repo avatar job payloads live in ./contracts.ts.
export interface AvatarResponse {
  readonly id: string;
  readonly status: AvatarStatus;
  readonly meshUrl: string | null;
  readonly thumbnailUrl: string | null;
  readonly polyCount: number | null;
  readonly processedAt: string | Date | null;
}
