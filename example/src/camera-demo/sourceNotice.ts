/**
 * What the setup screen says when the exercise cannot run, or runs with some
 * form rules off, on this phone's pose source (R09, core sources.ts).
 */
import type { SourceSupport } from '@gfe/core';
import type { MessageKey } from '../i18n';

type Translate = (
  key: MessageKey,
  vars?: Record<string, string | number>
) => string;

const JOINT_KEYS: Record<string, MessageKey> = {
  foot_index: 'joint.footIndex',
  heel: 'joint.heel',
};

/** Joint names a person can read, joined with commas. */
export function jointNames(joints: readonly string[], t: Translate): string {
  const names = joints.map((j) => {
    const base = j.replace(/^(left|right|mid)_/, '');
    const key = JOINT_KEYS[base];
    return key ? t(key) : base.replace(/_/g, ' ');
  });
  return [...new Set(names)].join(', ');
}

/** null when the exercise runs as written. */
export function sourceNotice(
  support: SourceSupport,
  t: Translate
): { blocked: boolean; text: string } | null {
  if (support.status === 'blocked') {
    return {
      blocked: true,
      text: t('camera.blockedOnSource', {
        joints: jointNames(support.missing, t),
      }),
    };
  }
  if (support.disabledRules.length) {
    return {
      blocked: false,
      text: t('camera.rulesOffOnSource', {
        count: support.disabledRules.length,
        joints: jointNames(
          support.disabledRules.flatMap((r) => r.missing),
          t
        ),
      }),
    };
  }
  return null;
}
