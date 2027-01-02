import { readFileSync } from 'node:fs';
import path from 'node:path';

interface BuildProfile {
  readonly developmentClient?: boolean;
  readonly distribution?: string;
  readonly autoIncrement?: boolean;
  readonly android?: { readonly buildType?: string };
  readonly env?: { readonly APP_ENV?: string };
}

const easJson = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../eas.json'), 'utf8'),
) as { readonly build: Readonly<Record<string, BuildProfile>> };

describe('eas.json build profiles', () => {
  it('builds the development profile as an internal dev client', () => {
    const profile = easJson.build.development;
    expect(profile?.developmentClient).toBe(true);
    expect(profile?.distribution).toBe('internal');
    expect(profile?.env?.APP_ENV).toBe('development');
  });

  it('builds preview as an APK, since an app bundle cannot be installed on a phone', () => {
    const profile = easJson.build.preview;
    expect(profile?.distribution).toBe('internal');
    expect(profile?.android?.buildType).toBe('apk');
  });

  it('leaves production as a Play Store app bundle with a rising version code', () => {
    const profile = easJson.build.production;
    expect(profile?.android?.buildType).toBeUndefined();
    expect(profile?.autoIncrement).toBe(true);
    expect(profile?.env?.APP_ENV).toBe('production');
  });
});
