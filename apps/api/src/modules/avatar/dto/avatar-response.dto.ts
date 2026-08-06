import type { Avatar } from '@serendeva/database';

/** Output shaping for `Avatar` rows -- mints signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6); never persists a URL. */
export class AvatarResponseDto {
  static async from(
    avatar: Avatar,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<Record<string, unknown>> {
    return {
      id: avatar.id,
      status: avatar.status,
      meshUrl: avatar.meshKey ? await getSignedUrl(avatar.meshKey) : null,
      thumbnailUrl: avatar.thumbnailKey ? await getSignedUrl(avatar.thumbnailKey) : null,
      polyCount: avatar.polyCount,
      processedAt: avatar.processedAt,
    };
  }
}
