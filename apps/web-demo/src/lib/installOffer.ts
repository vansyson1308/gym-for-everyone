/**
 * Which install offer the page may show (R14-web MS-17 c; R15-web E10,
 * ADR-0020). Pure: no DOM, tested in Node.
 */
export type InstallOffer = 'prompt' | 'ios' | null;

export type InstallEnv = {
  /** Opened from the home screen already. */
  standalone: boolean;
  /** Safari on an iPhone or iPad (`isIosSafari`). */
  ios: boolean;
  /** The person tapped a button of an earlier offer. */
  answered: boolean;
  /** The browser sent `beforeinstallprompt`. */
  event: boolean;
  /** Offered in this page load already. */
  offered: boolean;
};

/** Other iOS browsers and in-app browsers: no "Add to Home Screen" of Safari. */
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|Line\/|Zalo|MicroMessenger/;

/**
 * Safari on an iPhone or iPad: it has no install event, so it gets the
 * written steps instead ("Chia sẻ → Thêm vào Màn hình chính"). Told from
 * the user agent, the only way there is: `iPhone|iPad|iPod`, or a
 * "Macintosh" with a touch screen (iPadOS presents itself as a Mac). A
 * wrong guess only shows or hides one dismissible line of text.
 */
export function isIosSafari(nav: {
  userAgent: string;
  maxTouchPoints?: number;
}): boolean {
  const ua = nav.userAgent;
  const ios =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
  return ios && !NOT_SAFARI.test(ua);
}

/** null: installed, answered or offered already, or nothing to offer. */
export function decideOffer(env: InstallEnv): InstallOffer {
  if (env.standalone || env.answered || env.offered) return null;
  if (env.event) return 'prompt';
  if (env.ios) return 'ios';
  return null;
}
