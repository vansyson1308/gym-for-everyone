/** UI strings (Vietnamese default, English available; docs/DESIGN.md §1). */
import { createContext, useContext } from 'react';
import type { Locale } from '@gfe/session';

const vi = {
  'appName': 'Gym for Everyone',
  'tagline': 'PT ảo đếm rep và chấm form, ngay trên máy bạn',
  'nav.preview': 'Xem thử',
  'nav.camera': 'Tập thử',
  'nav.video': 'Chấm video',
  'nav.sources': 'Nguồn dữ liệu',
  'nav.privacy': 'Riêng tư',
  'privacyLine': 'Không tài khoản, không đám mây. Hình ảnh không rời máy bạn.',
  'language': 'English',
  'unit.reps': 'rep',
  'unit.s': 'giây',
  'unit.fps': 'khung/s',
  'target': 'Mục tiêu',
  'left': 'còn',
  'confirming': 'đang xác nhận',
  'held': 'đã giữ',
  'phase.top': 'trên',
  'phase.lowering': 'hạ',
  'phase.bottom': 'dưới',
  'phase.lifting': 'lên',
  'phase.hold': 'giữ',
  'phase': 'Pha',
  'tempo': 'Nhịp rep vừa xong',
  'tempo.down': 'hạ',
  'tempo.hold': 'dừng',
  'tempo.up': 'lên',
  'rom': 'Biên độ',
  'score': 'Điểm',
  'signal': 'Tín hiệu đếm',
  'repList': 'Từng rep',
  'summary': 'Tổng kết hiệp',
  'summary.valid': 'Rep hợp lệ',
  'summary.time': 'Thời gian',
  'summary.tempo': 'Nhịp trung bình',
  'summary.score': 'Điểm trung bình',
  'summary.main': 'Lời sửa chính',
  'summary.none': 'Không có lỗi nổi bật. Làm tốt lắm!',
  'summary.held': 'Thời gian giữ',
  'rest': 'Nghỉ',
  'restOver': 'Hết giờ nghỉ',
  'timerMode': 'Chế độ hẹn giờ',
  'support.fps': 'Khung/s đưa vào core',
  'play': 'Phát',
  'pause': 'Dừng',
  'restart': 'Phát lại',
  'slowDevice': 'Mô phỏng máy chậm (5 khung/s)',
  'speed': 'Tốc độ',
  'dataNote':
    'Dữ liệu: toạ độ khớp đã trích từ video công khai (không có hình người). Xem "Nguồn dữ liệu".',
  'camera.intro': 'Camera chạy trên máy bạn. Không ghi hình, không gửi đi đâu.',
  'camera.start': 'Bật camera',
  'camera.stop': 'Tắt camera',
  'camera.loading': 'Đang tải mô hình nhận dạng (9 MB, một lần)…',
  'camera.denied':
    'Không mở được camera. Hãy cho phép camera trong trình duyệt, hoặc dùng "Chấm video".',
  'camera.exercise': 'Bài tập',
  'camera.height': 'Chiều cao (không bắt buộc, cm)',
  'camera.go': 'Bắt đầu',
  'camera.hold': 'Giữ tư thế bắt đầu…',
  'camera.cue': 'Bắt đầu!',
  'camera.finish': 'Kết thúc hiệp',
  'camera.again': 'Tập hiệp nữa',
  'precheck': 'Kiểm tra trước khi tập',
  'precheck.note': 'Chỉ là gợi ý: bạn vẫn bắt đầu được bất cứ lúc nào.',
  'video.intro':
    'Chọn một video trên máy bạn. Video được xử lý ngay trong trình duyệt, không tải lên đâu.',
  'video.pick': 'Chọn video',
  'video.processing': 'Đang chấm',
  'video.done': 'Kết quả',
  'video.none': 'Không thấy người tập trong video.',
  'delegate': 'Bộ xử lý',
  'sources.title': 'Nguồn dữ liệu',
  'sources.intro':
    'Chế độ xem thử phát lại toạ độ khớp (không có hình) đã trích bằng MediaPipe từ các video công khai sau. Cảm ơn các tác giả.',
  'sources.set': 'Hiệp',
  'sources.author': 'Tác giả',
  'sources.license': 'Giấy phép',
  'sources.software': 'Phần mềm và mô hình',
  'privacy.title': 'Riêng tư',
  'privacy.p1':
    'Trang này không có máy chủ, không tài khoản, không analytics, không cookie.',
  'privacy.p2':
    'Sau khi tải, trang không gửi yêu cầu mạng nào ra ngoài. Mô hình nhận dạng và wasm tải từ chính nguồn của trang; mã kiểm tra sha256 của mô hình được so trước khi dùng.',
  'privacy.p3':
    'Hình camera và video bạn chọn chỉ được xử lý trong bộ nhớ của trình duyệt, không lưu, không gửi đi.',
  'privacy.p4':
    'Chính sách bảo mật nội dung (CSP) của trang chặn mọi kết nối tới nguồn khác. Một bài test tự động ghi lại mọi yêu cầu mạng ở cả ba chế độ và báo lỗi nếu có yêu cầu đi ra ngoài.',
  'estimate': '≈',
  'noData': '—',
} as const;

export type MessageKey = keyof typeof vi;

const en: Record<MessageKey, string> = {
  'appName': 'Gym for Everyone',
  'tagline':
    'A virtual coach that counts reps and scores form, right on your device',
  'nav.preview': 'Preview',
  'nav.camera': 'Try it',
  'nav.video': 'Score a video',
  'nav.sources': 'Data sources',
  'nav.privacy': 'Privacy',
  'privacyLine': 'No account, no cloud. Your images never leave your device.',
  'language': 'Tiếng Việt',
  'unit.reps': 'reps',
  'unit.s': 's',
  'unit.fps': 'frames/s',
  'target': 'Target',
  'left': 'left',
  'confirming': 'confirming',
  'held': 'held',
  'phase.top': 'top',
  'phase.lowering': 'lowering',
  'phase.bottom': 'bottom',
  'phase.lifting': 'lifting',
  'phase.hold': 'hold',
  'phase': 'Phase',
  'tempo': 'Last rep tempo',
  'tempo.down': 'down',
  'tempo.hold': 'pause',
  'tempo.up': 'up',
  'rom': 'Range',
  'score': 'Score',
  'signal': 'Counting signal',
  'repList': 'Reps',
  'summary': 'Set summary',
  'summary.valid': 'Valid reps',
  'summary.time': 'Time',
  'summary.tempo': 'Average tempo',
  'summary.score': 'Average score',
  'summary.main': 'Main correction',
  'summary.none': 'No standout fault. Well done!',
  'summary.held': 'Time held',
  'rest': 'Rest',
  'restOver': 'Rest is over',
  'timerMode': 'Timer mode',
  'support.fps': 'Frames/s into the core',
  'play': 'Play',
  'pause': 'Pause',
  'restart': 'Replay',
  'slowDevice': 'Simulate a slow device (5 frames/s)',
  'speed': 'Speed',
  'dataNote':
    'Data: joint coordinates extracted from public videos (no images of people). See "Data sources".',
  'camera.intro':
    'The camera runs on your device. Nothing is recorded or sent anywhere.',
  'camera.start': 'Turn on camera',
  'camera.stop': 'Turn off camera',
  'camera.loading': 'Loading the pose model (9 MB, once)…',
  'camera.denied':
    'Could not open the camera. Allow the camera in your browser, or use "Score a video".',
  'camera.exercise': 'Exercise',
  'camera.height': 'Height (optional, cm)',
  'camera.go': 'Start',
  'camera.hold': 'Hold the start position…',
  'camera.cue': 'Go!',
  'camera.finish': 'End set',
  'camera.again': 'Another set',
  'precheck': 'Before you start',
  'precheck.note': 'Suggestions only: you can start at any time.',
  'video.intro':
    'Pick a video on your device. It is processed right in the browser and uploaded nowhere.',
  'video.pick': 'Pick a video',
  'video.processing': 'Scoring',
  'video.done': 'Result',
  'video.none': 'No one exercising was found in the video.',
  'delegate': 'Processor',
  'sources.title': 'Data sources',
  'sources.intro':
    'Preview mode replays joint coordinates (no images) extracted with MediaPipe from these public videos. Thanks to their authors.',
  'sources.set': 'Set',
  'sources.author': 'Author',
  'sources.license': 'License',
  'sources.software': 'Software and model',
  'privacy.title': 'Privacy',
  'privacy.p1':
    'This page has no server, no account, no analytics and no cookies.',
  'privacy.p2':
    'Once loaded, the page sends no network request anywhere else. The pose model and wasm load from the page’s own origin; the model’s sha256 is checked before use.',
  'privacy.p3':
    'Camera images and the video you pick are processed only in the browser’s memory, never stored or sent.',
  'privacy.p4':
    'The page’s Content Security Policy blocks connections to any other origin. An automated test logs every network request in all three modes and fails on any request that leaves the page’s origin.',
  'estimate': '≈',
  'noData': '—',
};

export const STRINGS: Record<Locale, Record<MessageKey, string>> = { vi, en };

export type I18n = { locale: Locale; t: (k: MessageKey) => string };

export const I18nContext = createContext<I18n>({
  locale: 'vi',
  t: (k) => vi[k],
});

export function useI18n(): I18n {
  return useContext(I18nContext);
}

export function seconds(ms: number, locale: Locale, digits = 1): string {
  const s = (ms / 1000).toFixed(digits);
  return locale === 'vi' ? s.replace('.', ',') : s;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
