import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import {
  findHardcodedStrings,
  findHardcodedStringsInSource,
} from '../findHardcodedStrings';

const APP_SRC = path.resolve(__dirname, '../../../example/src');

describe('findHardcodedStringsInSource', () => {
  it('flags JSX text, string children and user-facing props', () => {
    const found = findHardcodedStringsInSource(
      'Sample.tsx',
      [
        'const A = () => <Text>Xin chào</Text>;',
        "const B = () => <Text>{'Start'}</Text>;",
        'const C = () => <Button label="Bắt đầu" />;',
        "const D = () => <View accessibilityLabel={'Close'} />;",
        'const E = () => <Text>{`Rep ${n}`}</Text>;',
      ].join('\n')
    );
    expect(found.map((f) => f.text)).toEqual([
      'Xin chào',
      'Start',
      'Bắt đầu',
      'Close',
      'Rep',
    ]);
  });

  it('allows translated text, numbers, symbols and non-UI props', () => {
    const found = findHardcodedStringsInSource(
      'Sample.tsx',
      [
        "const A = () => <Text>{t('home.title')}</Text>;",
        'const B = () => <Text>{count} / 100 •</Text>;',
        'const C = () => <View testID="home-screen" pointerEvents="none" />;',
        'const D = () => <Text>{`‹ ${t("common.back")}`}</Text>;',
      ].join('\n')
    );
    expect(found).toEqual([]);
  });
});

describe('app UI (example/src)', () => {
  it('has no hard-coded user-facing strings; use i18n keys instead', () => {
    const found = findHardcodedStrings(APP_SRC).map(
      (f) => `${path.relative(APP_SRC, f.file)}:${f.line} "${f.text}"`
    );
    expect(found).toEqual([]);
  });
});
