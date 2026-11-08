import { AvatarModelCache } from '../../../../src/core/capabilities/models/avatarModelCache';
import { GetTryOnSceneUseCase } from '../../../../src/features/try-on/domain/usecases/GetTryOnSceneUseCase';
import { localFiles } from '../../../helpers/files';

it('limits stored private outfit scenes to ten files', async () => {
  const cache = new AvatarModelCache('try-on-models', false);
  for (let i = 0; i < 12; i += 1)
    await cache.fileForModel(
      `scene-${i}`,
      `https://models.example.test/${i}.glb`,
    );
  const files = [...localFiles()].filter(uri => uri.includes('try-on-models'));
  expect(files).toHaveLength(10);
  expect(files).toContain('file:///cache/try-on-models/scene-11.glb');
});

it('keeps concurrent scenes for two different visible looks', async () => {
  const cache = new AvatarModelCache('try-on-models', false);
  const files = await Promise.all(
    ['look-one', 'look-two'].map(key =>
      cache.fileForModel(key, `https://models.example.test/${key}.glb`),
    ),
  );
  expect(files).toHaveLength(2);
  expect(files[0]).not.toBe(files[1]);
  for (const uri of files) expect(localFiles().has(uri)).toBe(true);
});

it('rejects a non-HTTPS scene URL before downloading it', () => {
  const download = jest.fn(async () => 'file:///cache/model.glb');
  const useCase = new GetTryOnSceneUseCase(download);
  expect(() => useCase.execute('file:///private/model.glb')).toThrow(
    'Invalid scene URL',
  );
  expect(download).not.toHaveBeenCalled();
});
