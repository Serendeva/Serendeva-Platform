import { describe, expect, it, vi } from 'vitest';
import { AvatarResponseDto } from '../dto/avatar-response.dto';

function makeAvatar(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'avt_1',
    userId: 'usr_1',
    status: 'READY',
    meshKey: 'users/usr_1/avatar/avt_1/model.glb',
    thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
    polyCount: 15000,
    fileSize: 2400000,
    jobId: 'job_1',
    errorMessage: null,
    processedAt: new Date('2026-08-01T00:00:00.000Z'),
    createdAt: new Date('2026-07-31T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    ...overrides,
  } as never;
}

describe('AvatarResponseDto', () => {
  it('signs meshKey/thumbnailKey into URLs and never leaks raw keys', async () => {
    const getSignedUrl = vi.fn(async (key: string) => `https://signed.example/${key}`);
    const dto = await AvatarResponseDto.from(makeAvatar(), getSignedUrl);

    expect(dto).toEqual({
      id: 'avt_1',
      status: 'READY',
      meshUrl: 'https://signed.example/users/usr_1/avatar/avt_1/model.glb',
      thumbnailUrl: 'https://signed.example/users/usr_1/avatar/avt_1/thumb.webp',
      polyCount: 15000,
      processedAt: new Date('2026-08-01T00:00:00.000Z'),
    });
    expect(dto.meshKey).toBeUndefined();
    expect(dto.jobId).toBeUndefined();
    expect(dto.errorMessage).toBeUndefined();
  });

  it('returns null URLs when the avatar has no generated assets yet', async () => {
    const getSignedUrl = vi.fn(async (key: string) => `https://signed.example/${key}`);
    const dto = await AvatarResponseDto.from(
      makeAvatar({
        status: 'GENERATING',
        meshKey: null,
        thumbnailKey: null,
        polyCount: null,
        processedAt: null,
      }),
      getSignedUrl,
    );

    expect(dto.meshUrl).toBeNull();
    expect(dto.thumbnailUrl).toBeNull();
    expect(getSignedUrl).not.toHaveBeenCalled();
  });
});
