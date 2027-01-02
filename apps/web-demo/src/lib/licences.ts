/**
 * Everything third-party that ships in the built web app (R31), with its
 * licence. One source for the Licences page (`#/licences`) and for
 * `public/licenses.txt` (`licencesTxt.ts`, written by
 * `scripts/legal-pages.ts`; a unit test checks the file matches, and that
 * every runtime dependency of this app is listed).
 *
 * What ships: the npm `dependencies` of apps/web-demo and what they pull in
 * (react-dom → scheduler), Vite's small runtime helpers, the MediaPipe wasm
 * and model copied into public/, the exercise configs from the upstream
 * repository (content/exercises), the generated coach voice clips, and the
 * joint coordinates of the preview sets. The @gfe/* workspace packages are
 * this project's own code (MIT) and have no dependencies.
 */
import type { Locale } from '@gfe/session';

export type LicenceId = 'MIT' | 'Apache-2.0' | 'CC-BY-4.0' | 'PD-USGov';

export type Component = {
  id: string;
  name: string;
  /** The npm package, when it is one. */
  npm?: string;
  version?: string;
  licence: LicenceId;
  /** Copyright notice, or the author of a public-domain work. */
  copyright: string;
  url: string;
  /** What of it ships in the app. */
  ships: Record<Locale, string>;
  /** A NOTICE file the licence asks to pass on, verbatim. */
  notice?: string;
};

export const LICENCE_NAMES: Record<LicenceId, string> = {
  'MIT': 'MIT License',
  'Apache-2.0': 'Apache License 2.0',
  'CC-BY-4.0': 'Creative Commons Attribution 4.0 International',
  'PD-USGov': 'Public domain, U.S. Government work',
};

export const CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const CC_BY_4_LEGALCODE =
  'https://creativecommons.org/licenses/by/4.0/legalcode';

/**
 * Required by DVIDS for its visual information, verbatim from
 * https://www.dvidshub.net/about/copyright (read 2027-01-02; the page uses
 * the department's secondary name, Department of War).
 */
export const DOD_DISCLAIMER =
  'The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.';
export const DOD_DISCLAIMER_VI =
  'Việc xuất hiện tư liệu hình ảnh của Bộ Chiến tranh Hoa Kỳ (DoW) không hàm ý và không cấu thành sự tán thành của DoW.';

/** A DVIDS page (www.dvidshub.net), read from the address itself. */
export function isDvids(page: string | null | undefined): boolean {
  if (!page) return false;
  try {
    const host = new URL(page).hostname;
    return host === 'dvidshub.net' || host.endsWith('.dvidshub.net');
  } catch {
    return false;
  }
}

/** VieNeu-TTS's NOTICE (https://github.com/pnnbao97/VieNeu-TTS/blob/main/NOTICE). */
export const VIENEU_NOTICE = `VieNeu-TTS
Copyright 2025-2026 Pham Nguyen Ngoc Bao

This product includes software and models developed by
Pham Nguyen Ngoc Bao (https://github.com/pnnbao97/VieNeu-TTS).`;

/** The preset voice of the coach clips (tools/voice/build.py, manifest). */
export const VOICE_NAME = 'Minh Quân';

export const APP_LICENCE = {
  name: 'Gym for Everyone',
  licence: 'MIT' as const,
  copyright: [
    'Copyright (c) 2026 Gautham495',
    'Copyright (c) 2026 Gym for Everyone contributors',
  ],
  url: 'https://github.com/vansyson1308/gym-for-everyone',
};

export const COMPONENTS: readonly Component[] = [
  {
    id: 'upstream',
    name: 'react-native-nitro-pose-exercises',
    licence: 'MIT',
    copyright: 'Copyright (c) 2026 Gautham495',
    url: 'https://github.com/Gautham495/react-native-nitro-pose-exercises',
    ships: {
      vi: 'Dự án này là bản fork của thư viện. Cấu hình bài tập (content/exercises) chuyển từ cấu hình gốc của thư viện.',
      en: 'This project is a fork of the library. The exercise configs (content/exercises) are converted from its original configs.',
    },
  },
  {
    id: 'react',
    name: 'React',
    npm: 'react',
    version: '19.2.3',
    licence: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://github.com/facebook/react',
    ships: {
      vi: 'Thư viện giao diện (JavaScript).',
      en: 'The user interface library (JavaScript).',
    },
  },
  {
    id: 'react-dom',
    name: 'React DOM',
    npm: 'react-dom',
    version: '19.2.3',
    licence: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://github.com/facebook/react',
    ships: {
      vi: 'Phần vẽ giao diện lên trang (JavaScript).',
      en: 'Renders the interface in the page (JavaScript).',
    },
  },
  {
    id: 'scheduler',
    name: 'scheduler',
    npm: 'scheduler',
    version: '0.27.0',
    licence: 'MIT',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://github.com/facebook/react/tree/main/packages/scheduler',
    ships: {
      vi: 'Đi kèm React DOM (JavaScript).',
      en: 'Comes with React DOM (JavaScript).',
    },
  },
  {
    id: 'tasks-vision',
    name: 'MediaPipe Tasks Vision',
    npm: '@mediapipe/tasks-vision',
    version: '0.10.32',
    licence: 'Apache-2.0',
    copyright: 'Copyright The MediaPipe Authors (Google LLC)',
    url: 'https://github.com/google-ai-edge/mediapipe',
    ships: {
      vi: 'Bộ nhận dạng tư thế: JavaScript và WebAssembly, tải từ chính trang này.',
      en: 'The pose detector: JavaScript and WebAssembly, served from this page itself.',
    },
  },
  {
    id: 'pose-model',
    name: 'MediaPipe Pose Landmarker model (pose_landmarker_full.task, float16, version 1)',
    licence: 'Apache-2.0',
    copyright: 'Copyright Google LLC',
    url: 'https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker',
    ships: {
      vi: 'Tệp mô hình, không sửa đổi, tải từ chính trang này.',
      en: 'The model file, unmodified, served from this page itself.',
    },
  },
  {
    id: 'vite',
    name: 'Vite',
    version: '7.3.8',
    licence: 'MIT',
    copyright:
      'Copyright (c) 2019-present, VoidZero Inc. and Vite contributors',
    url: 'https://github.com/vitejs/vite',
    ships: {
      vi: 'Công cụ đóng gói; vài đoạn mã trợ giúp nhỏ của nó nằm trong tệp JavaScript của trang.',
      en: 'The build tool; a few small helper functions of it are in the page’s JavaScript.',
    },
  },
  {
    id: 'vieneu',
    name: `VieNeu-TTS v3 Turbo (vieneu 3.8.7), giọng / voice “${VOICE_NAME}”`,
    licence: 'Apache-2.0',
    copyright: 'Copyright 2025-2026 Pham Nguyen Ngoc Bao',
    url: 'https://github.com/pnnbao97/VieNeu-TTS',
    ships: {
      vi: `Giọng HLV: các clip MP3 sinh bằng VieNeu-TTS với giọng có sẵn “${VOICE_NAME}”, giữ watermark âm thanh mặc định. Không kèm mô hình.`,
      en: `The coach voice: MP3 clips generated with VieNeu-TTS in the preset voice “${VOICE_NAME}”, with its default audio watermark. The model is not included.`,
    },
    notice: VIENEU_NOTICE,
  },
  {
    id: 'mendeley',
    name: 'Multi-View Fitness Exercise Video Dataset (Good/Bad Form), Mendeley Data, doi:10.17632/kgbb3yn47p.2',
    licence: 'CC-BY-4.0',
    copyright:
      'Duddela Sai Prashanth, Priya Kamath, Rakshith Bhandary, S Ashlesh Pai, Pratham PN, Advith P, Abhishek Mashetty',
    url: 'https://data.mendeley.com/datasets/kgbb3yn47p/2',
    ships: {
      vi: 'Toạ độ khớp của các hiệp xem thử (đã sửa đổi: chỉ giữ toạ độ khớp, bỏ điểm mặt chi tiết; số rep và nhãn lỗi là của dự án). Không có video hay hình ảnh.',
      en: 'Joint coordinates of preview sets (changed: only joint coordinates kept, detailed face points dropped; rep counts and fault labels are ours). No video or image.',
    },
  },
  {
    id: 'mmfit',
    name: 'MM-Fit dataset (IMWUT 2020), doi:10.5281/zenodo.7672767',
    licence: 'CC-BY-4.0',
    copyright: 'David Strömbäck, Sangxia Huang, Valentin Radu',
    url: 'https://zenodo.org/records/7672767',
    ships: {
      vi: 'Toạ độ khớp của các hiệp xem thử (đã sửa đổi: cắt hiệp, chỉ giữ toạ độ khớp). Không có video hay hình ảnh.',
      en: 'Joint coordinates of preview sets (changed: sets trimmed, only joint coordinates kept). No video or image.',
    },
  },
  {
    id: 'dvids-825280',
    name: 'DVIDS video 825280, “Forearm Plank”',
    licence: 'PD-USGov',
    copyright: 'Staff Sgt. Randall Moose, 301st Fighter Wing',
    url: 'https://www.dvidshub.net/video/825280/forearm-plank',
    ships: {
      vi: 'Toạ độ khớp của hiệp plank xem thử. Không có video hay hình ảnh.',
      en: 'Joint coordinates of the plank preview set. No video or image.',
    },
  },
];

/** One line per licence: what the reader may do (CC BY: a summary only). */
export const LICENCE_SUMMARY: Record<LicenceId, Record<Locale, string>> = {
  'MIT': {
    vi: 'Được dùng, sửa, phân phối, kể cả thương mại, với điều kiện giữ thông báo bản quyền và toàn văn giấy phép.',
    en: 'Use, change and distribute, commercially too, provided the copyright notice and the licence text are kept.',
  },
  'Apache-2.0': {
    vi: 'Được dùng, sửa, phân phối, kể cả thương mại, với điều kiện kèm toàn văn giấy phép, giữ thông báo bản quyền và nội dung tệp NOTICE nếu có, và ghi rõ tệp đã sửa.',
    en: 'Use, change and distribute, commercially too, provided the licence text, the copyright notices and any NOTICE file go with it, and changed files are marked.',
  },
  'CC-BY-4.0': {
    vi: 'Bạn được chia sẻ và phóng tác (kể cả thương mại) với điều kiện ghi công tác giả, dẫn đường tới giấy phép và nói rõ đã sửa đổi gì; không được đặt thêm hạn chế pháp lý hay biện pháp kỹ thuật ngăn người khác làm điều giấy phép cho phép. Đây chỉ là tóm tắt, không thay cho văn bản pháp lý.',
    en: 'You may share and adapt the material, commercially too, provided you give appropriate credit, link to the licence and indicate if changes were made; you may not apply legal terms or technological measures that restrict others from doing anything the licence permits. This is a summary only, not a substitute for the legal code.',
  },
  'PD-USGov': {
    vi: 'Tác phẩm của nhân viên Chính phủ Hoa Kỳ làm trong phạm vi công vụ không được bảo hộ bản quyền tại Hoa Kỳ (17 U.S.C. § 105). DVIDS yêu cầu hiển thị lời miễn trừ dưới đây.',
    en: 'Works made by U.S. Government employees as part of their official duties are not protected by copyright in the United States (17 U.S.C. § 105). DVIDS asks that the disclaimer below is shown.',
  },
};

/** Components under each licence, in page order. */
export function byLicence(id: LicenceId): Component[] {
  return COMPONENTS.filter((c) => c.licence === id);
}

export const LICENCE_ORDER: readonly LicenceId[] = [
  'MIT',
  'Apache-2.0',
  'CC-BY-4.0',
  'PD-USGov',
];
