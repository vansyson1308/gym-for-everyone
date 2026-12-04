import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { APP_VERSION } from '../appInfo';

const read = (rel: string) =>
  readFileSync(path.resolve(__dirname, '..', '..', rel), 'utf8');

describe('app identity', () => {
  it('APP_VERSION matches example/package.json', () => {
    expect(APP_VERSION).toBe(JSON.parse(read('package.json')).version);
  });

  it('uses the Gym for Everyone Android application id and version name', () => {
    const gradle = read('android/app/build.gradle');
    expect(gradle).toMatch(/applicationId "com\.gymforeveryone\.app"/);
    expect(gradle).toContain(`versionName "${APP_VERSION}"`);
  });

  it('uses the Gym for Everyone iOS bundle id and display name', () => {
    const pbx = read('ios/NitroPoseExercisesExample.xcodeproj/project.pbxproj');
    expect(pbx).not.toMatch(
      /PRODUCT_BUNDLE_IDENTIFIER = (?!com\.gymforeveryone\.app;)/
    );
    expect(pbx).toContain(
      'PRODUCT_BUNDLE_IDENTIFIER = com.gymforeveryone.app;'
    );
    const plist = read('ios/NitroPoseExercisesExample/Info.plist');
    expect(plist).toMatch(
      /<key>CFBundleDisplayName<\/key>\s*<string>Gym for Everyone<\/string>/
    );
  });

  it('registers the same component name in JS, Android and iOS', () => {
    const appJson = JSON.parse(read('app.json'));
    expect(appJson.displayName).toBe('Gym for Everyone');
    const activity = read(
      'android/app/src/main/java/com/gymforeveryone/app/MainActivity.kt'
    );
    expect(activity).toContain(`"${appJson.name}"`);
    expect(read('ios/NitroPoseExercisesExample/AppDelegate.swift')).toContain(
      `withModuleName: "${appJson.name}"`
    );
  });
});
