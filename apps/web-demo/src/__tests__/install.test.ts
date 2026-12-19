/**
 * R15-web E10 (ADR-0020): which install offer a browser gets. iPhone and
 * iPad Safari have no `beforeinstallprompt`; they are told by user agent.
 */
import { describe, expect, it } from '@jest/globals';
import { STRINGS } from '../lib/i18n';
import { decideOffer, isIosSafari, type InstallEnv } from '../lib/installOffer';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadSafariOld:
    'Mozilla/5.0 (iPad; CPU OS 12_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
  // iPadOS 13+ and desktop Safari send the same string.
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  iphoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  iphoneFacebook:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.34.108]',
  iphoneZalo:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/24.06',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  desktopFirefox:
    'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
};

describe('isIosSafari (user agent)', () => {
  it('iPhone and iPad Safari', () => {
    expect(isIosSafari({ userAgent: UA.iphoneSafari })).toBe(true);
    expect(isIosSafari({ userAgent: UA.ipadSafariOld })).toBe(true);
  });

  it('iPadOS says it is a Mac: the touch screen tells them apart', () => {
    expect(isIosSafari({ userAgent: UA.macSafari, maxTouchPoints: 5 })).toBe(
      true
    );
    expect(isIosSafari({ userAgent: UA.macSafari, maxTouchPoints: 0 })).toBe(
      false
    );
    expect(isIosSafari({ userAgent: UA.macSafari })).toBe(false);
  });

  it('not other iOS browsers or in-app browsers, not other systems', () => {
    for (const ua of [
      UA.iphoneChrome,
      UA.iphoneFirefox,
      UA.iphoneFacebook,
      UA.iphoneZalo,
      UA.androidChrome,
      UA.desktopFirefox,
    ])
      expect(isIosSafari({ userAgent: ua, maxTouchPoints: 5 })).toBe(false);
  });
});

describe('decideOffer', () => {
  const base: InstallEnv = {
    standalone: false,
    ios: false,
    answered: false,
    event: false,
    offered: false,
  };

  it('iOS Safari without an install event gets the written steps', () => {
    expect(decideOffer({ ...base, ios: true })).toBe('ios');
  });

  it('a browser with the install event gets the prompt', () => {
    expect(decideOffer({ ...base, event: true })).toBe('prompt');
    expect(decideOffer({ ...base, event: true, ios: true })).toBe('prompt');
  });

  it('nothing when installed, answered or offered already', () => {
    for (const k of ['standalone', 'answered', 'offered'] as const) {
      expect(decideOffer({ ...base, ios: true, [k]: true })).toBeNull();
      expect(decideOffer({ ...base, event: true, [k]: true })).toBeNull();
    }
  });

  it('nothing to offer elsewhere (desktop Safari, Firefox)', () => {
    expect(decideOffer(base)).toBeNull();
  });
});

describe('the iOS steps name the two taps', () => {
  it('Chia sẻ → Thêm vào Màn hình chính / Share → Add to Home Screen', () => {
    expect(STRINGS.vi['install.ios']).toMatch(
      /Chia sẻ.*→.*Thêm vào Màn hình chính/
    );
    expect(STRINGS.en['install.ios']).toMatch(/Share.*→.*Add to Home Screen/);
    expect(STRINGS.vi['install.ios.ok']).toBeTruthy();
  });
});
