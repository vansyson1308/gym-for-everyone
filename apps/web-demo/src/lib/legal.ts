/**
 * The medical disclaimer, the privacy policy and the terms of use (R30), in
 * Vietnamese and English. One source for the in-app pages (`#/privacy`,
 * `#/terms`) and for the static copies `public/privacy.html` and
 * `public/terms.html` that store listings link to (`legalHtml.ts`, checked
 * to match by a unit test). Plain text only: links are named by where they
 * go, and each place decides the address.
 *
 * Every claim about data here is checked against the code: no account, no
 * server of the project, no cookies, no analytics (tests/privacy.spec.ts
 * fails on any request to another origin and on any cookie).
 */
import type { Locale } from '@gfe/session';

/** Shown as "Cập nhật" / "Last updated". */
export const LEGAL_UPDATED = '2027-01-02';
export const ISSUES_URL =
  'https://github.com/vansyson1308/gym-for-everyone/issues';

/**
 * Where a link goes: the app's own pages (and `licenses.txt`, R31), or the
 * project's issues page.
 */
export type LegalLinkTo =
  | 'privacy'
  | 'terms'
  | 'sources'
  | 'licences'
  | 'issues'
  | 'app';
export type LegalLink = { to: LegalLinkTo; text: string };
export type LegalSection = {
  id: string;
  h: string;
  p?: readonly string[];
  list?: readonly string[];
  links?: readonly LegalLink[];
};
export type LegalDoc = {
  title: string;
  updatedLabel: string;
  intro: string;
  sections: readonly LegalSection[];
};

export type Disclaimer = {
  title: string;
  /** One line for the home page. */
  short: string;
  points: readonly string[];
};

export const DISCLAIMER: Record<Locale, Disclaimer> = {
  vi: {
    title: 'Lưu ý về sức khoẻ',
    short:
      'Ứng dụng không phải thiết bị y tế. Số đếm và lời nhắc chỉ là ước tính từ camera, có thể sai. Thấy đau, chóng mặt hay khó thở thì dừng ngay.',
    points: [
      'Gym for Everyone không phải thiết bị y tế và không dùng để chẩn đoán, điều trị hay phòng ngừa bất kỳ bệnh nào.',
      'Số rep, thời gian giữ, lời nhắc tư thế và mức tải là ước tính từ hình camera. Chúng có thể sai, nhất là khi thiếu sáng, bị che hoặc đặt máy lệch góc.',
      'Dừng tập ngay nếu bạn thấy đau, chóng mặt, tức hoặc đau ngực, hay khó thở. Nếu các dấu hiệu đó không hết khi nghỉ, hãy tìm trợ giúp y tế.',
      'Hỏi ý kiến bác sĩ trước khi bắt đầu nếu bạn có bệnh đang theo dõi, đang mang thai, mới bị chấn thương hoặc mới phẫu thuật.',
    ],
  },
  en: {
    title: 'A note on your health',
    short:
      'This app is not a medical device. Counts and cues are estimates from the camera and can be wrong. Stop at once if you feel pain, dizziness or shortness of breath.',
    points: [
      'Gym for Everyone is not a medical device and does not diagnose, treat or prevent any condition.',
      'Reps, hold times, form cues and load figures are estimates from the camera image. They can be wrong, especially in poor light, when you are partly hidden or when the phone is at an angle.',
      'Stop at once if you feel pain, dizziness, chest pain or tightness, or shortness of breath. If it does not go away with rest, seek medical help.',
      'Ask a doctor before you start if you have a health condition, are pregnant, were recently injured or recently had surgery.',
    ],
  },
};

export const PRIVACY: Record<Locale, LegalDoc> = {
  vi: {
    title: 'Chính sách riêng tư',
    updatedLabel: 'Cập nhật',
    intro:
      'Gym for Everyone là dự án mã nguồn mở. Ứng dụng chạy ngay trong trình duyệt của bạn: không tài khoản, không máy chủ riêng của dự án, không cookie, không analytics. Dưới đây là mọi thứ ứng dụng xử lý và giữ lại.',
    sections: [
      {
        id: 'camera',
        h: 'Camera và video',
        p: [
          'Hình từ camera, và video bạn chọn để chấm, chỉ được xử lý trong bộ nhớ của trình duyệt trên máy bạn để tìm vị trí các khớp. Hình không được lưu, không được gửi đi đâu. Mô hình nhận dạng tư thế tải từ chính trang này và chạy trên máy bạn.',
          'Thẻ kết quả và clip avatar được vẽ trên máy từ toạ độ khớp, không có hình camera. Chúng chỉ rời trang khi bạn bấm Chia sẻ hoặc Tải về, tới nơi bạn chọn.',
        ],
      },
      {
        id: 'stored',
        h: 'Những gì được giữ trên máy bạn',
        p: [
          'Ứng dụng chỉ ghi vào bộ nhớ của trình duyệt trên máy bạn, không ghi ở nơi nào khác:',
        ],
        list: [
          'Lịch sử buổi tập (số rep, thời gian, hiệp), chỉ khi bạn chọn lưu, và lựa chọn lưu đó.',
          'Ngôn ngữ bạn chọn, bật/tắt “Nhìn cơ”, và câu trả lời cho lời mời thêm vào màn hình chính.',
          'Ngày bạn hoàn thành phần kiểm tra sức khoẻ trước buổi tập camera đầu tiên. Câu trả lời của bạn không được lưu: chúng chỉ nằm trên màn hình hỏi và mất khi bạn rời màn hình đó. Sau 180 ngày ứng dụng hỏi lại.',
          'Số đếm của buổi đang dở, giữ tạm trong thẻ trình duyệt đang mở để không mất khi có cuộc gọi hoặc tải lại trang; buổi dừng vì đau cũng được nhớ ở đây để gợi ý sau không nặng hơn. Chúng mất khi bạn đóng thẻ, trừ các buổi bạn đã lưu (trình duyệt có thể mở lại thẻ nếu bạn bật khôi phục phiên).',
          'Các tệp của chính ứng dụng (giao diện, giọng đọc, mô hình nhận dạng) để mở được khi mất mạng. Trong đó không có gì về bạn.',
        ],
      },
      {
        id: 'never',
        h: 'Những gì không có',
        list: [
          'Không tài khoản, không đăng nhập.',
          'Không cookie, không analytics, không quảng cáo, không theo dõi.',
          'Không gửi dữ liệu của bạn tới dự án hay bên thứ ba nào. Chính sách bảo mật nội dung (CSP) của trang chặn mọi kết nối tới nguồn khác, và một bài test tự động báo lỗi nếu có yêu cầu nào đi ra ngoài.',
        ],
      },
      {
        id: 'hosting',
        h: 'Nơi đặt trang',
        p: [
          'Trang được phục vụ bởi GitHub Pages. Như mọi máy chủ web, GitHub nhận các thông tin kỹ thuật cần để gửi trang tới bạn (ví dụ địa chỉ IP) và xử lý theo chính sách riêng tư của GitHub. Dự án không nhận được các thông tin đó.',
        ],
      },
      {
        id: 'delete',
        h: 'Xoá dữ liệu',
        p: [
          'Nút “Xoá mọi dữ liệu của bạn trên trang này” ở trang Riêng tư trong ứng dụng xoá hết những gì ở trên (trừ các tệp của chính ứng dụng), ở mọi thẻ đang mở trang. Muốn xoá cả các tệp của ứng dụng, hãy xoá dữ liệu trang web trong cài đặt trình duyệt.',
        ],
        links: [{ to: 'privacy', text: 'Mở trang Riêng tư trong ứng dụng' }],
      },
      {
        id: 'children',
        h: 'Trẻ em',
        p: [
          'Ứng dụng không dành cho người dưới 16 tuổi nếu không có cha mẹ hoặc người giám hộ đồng ý và theo dõi. Ứng dụng không hỏi tuổi và không thu thập thông tin về trẻ em.',
        ],
      },
      {
        id: 'contact',
        h: 'Thay đổi và liên hệ',
        p: [
          'Khi chính sách này thay đổi, ngày cập nhật ở đầu trang sẽ đổi theo. Câu hỏi hoặc góp ý: mở một issue trên trang GitHub của dự án.',
        ],
        links: [
          { to: 'issues', text: 'Trang issues của dự án trên GitHub' },
          { to: 'terms', text: 'Điều khoản sử dụng' },
        ],
      },
    ],
  },
  en: {
    title: 'Privacy policy',
    updatedLabel: 'Last updated',
    intro:
      'Gym for Everyone is an open-source project. The app runs right in your browser: no account, no server of the project, no cookies, no analytics. Below is everything the app handles and keeps.',
    sections: [
      {
        id: 'camera',
        h: 'Camera and video',
        p: [
          'Camera images, and a video you pick to score, are processed only in the browser’s memory on your device to find the position of your joints. They are never stored and never sent anywhere. The pose model loads from this page itself and runs on your device.',
          'The result card and the avatar clip are drawn on your device from joint coordinates, with no camera image. They leave the page only when you tap Share or Download, to the place you pick.',
        ],
      },
      {
        id: 'stored',
        h: 'What is kept on your device',
        p: [
          'The app writes only to your browser’s storage on your device, nowhere else:',
        ],
        list: [
          'The workout history (reps, times, sets), only if you choose to keep it, and that choice.',
          'The language you picked, whether “Muscle view” is on, and your answer to the add-to-home-screen offer.',
          'The date you completed the health check before your first workout. Your answers are not stored: they exist only on the screen that asks them and are gone when you leave it. After 180 days the app asks again.',
          'The numbers of an unfinished workout, held in the open browser tab so that a call or a reload does not lose them; a workout stopped by pain is remembered there too, so that the next suggestion is no harder. They are gone when you close the tab, except the workouts you kept (a browser that restores its session may bring them back).',
          'The app’s own files (screens, voice, pose model) so that it opens without a connection. Nothing in them is about you.',
        ],
      },
      {
        id: 'never',
        h: 'What there is not',
        list: [
          'No account, no sign-in.',
          'No cookies, no analytics, no ads, no tracking.',
          'Your data is not sent to the project or to any third party. The page’s Content Security Policy blocks connections to any other origin, and an automated test fails if any request leaves the page’s origin.',
        ],
      },
      {
        id: 'hosting',
        h: 'Where the page is hosted',
        p: [
          'The page is served by GitHub Pages. Like any web server, GitHub receives the technical information needed to deliver the page to you (such as your IP address) and handles it under GitHub’s own privacy statement. The project does not receive it.',
        ],
      },
      {
        id: 'delete',
        h: 'Deleting your data',
        p: [
          'The “Delete all your data on this page” button on the app’s Privacy page deletes everything above (except the app’s own files), in every tab that has the page open. To remove the app’s files too, clear the site data in your browser’s settings.',
        ],
        links: [{ to: 'privacy', text: 'Open the Privacy page in the app' }],
      },
      {
        id: 'children',
        h: 'Children',
        p: [
          'The app is not for anyone under 16 without a parent’s or guardian’s consent and supervision. The app does not ask for age and collects no information about children.',
        ],
      },
      {
        id: 'contact',
        h: 'Changes and contact',
        p: [
          'When this policy changes, the date at the top changes with it. Questions or feedback: open an issue on the project’s GitHub page.',
        ],
        links: [
          { to: 'issues', text: 'The project’s issues page on GitHub' },
          { to: 'terms', text: 'Terms of use' },
        ],
      },
    ],
  },
};

export const TERMS: Record<Locale, LegalDoc> = {
  vi: {
    title: 'Điều khoản sử dụng',
    updatedLabel: 'Cập nhật',
    intro:
      'Khi dùng Gym for Everyone, bạn đồng ý với các điều khoản dưới đây. Hãy đọc kỹ, nhất là phần về sức khoẻ.',
    sections: [
      {
        id: 'what',
        h: 'Ứng dụng làm gì',
        p: [
          'Gym for Everyone là huấn luyện viên tập tại nhà miễn phí, mã nguồn mở (giấy phép MIT). Ứng dụng dùng camera để ước tính tư thế, đếm rep, tính thời gian giữ và nhắc tư thế, có giọng đọc tiếng Việt. Mọi xử lý chạy trên máy bạn.',
        ],
      },
      {
        id: 'health',
        h: 'Sức khoẻ của bạn',
        p: [
          'Ứng dụng không thay cho bác sĩ, chuyên viên vật lý trị liệu hay huấn luyện viên được đào tạo. Bạn tự quyết định có tập hay không và tập đến mức nào. Hãy tập trong khả năng, ở chỗ đủ rộng, nền không trơn, không có vật dễ vấp hay va vào.',
          'Trước buổi tập đầu tiên với camera, ứng dụng hỏi vài câu về sức khoẻ. Nếu bạn trả lời “có” ở câu nào, hãy hỏi ý kiến bác sĩ hoặc chuyên viên vật lý trị liệu trước. Nếu vẫn tập, bạn xác nhận rằng mình đã hiểu và tự chịu trách nhiệm.',
        ],
      },
      {
        id: 'age',
        h: 'Tuổi',
        p: [
          'Ứng dụng dành cho người từ 16 tuổi. Người dưới 16 tuổi chỉ dùng khi có cha mẹ hoặc người giám hộ đồng ý và theo dõi.',
        ],
      },
      {
        id: 'accuracy',
        h: 'Độ chính xác',
        p: [
          'Số rep, thời gian giữ, lời nhắc tư thế, mức tải và gợi ý buổi sau đều là ước tính tự động. Dự án không bảo đảm chúng đúng, đầy đủ, hay phù hợp với bạn.',
        ],
      },
      {
        id: 'liability',
        h: 'Không bảo đảm và giới hạn trách nhiệm',
        p: [
          'Ứng dụng được cung cấp miễn phí, “theo hiện trạng”, không kèm bảo đảm nào. Trong phạm vi pháp luật cho phép, những người phát triển dự án không chịu trách nhiệm về chấn thương, thiệt hại hay mất mát phát sinh từ việc dùng ứng dụng. Điều này không hạn chế các quyền mà pháp luật không cho phép loại trừ, kể cả quyền của người tiêu dùng.',
        ],
      },
      {
        id: 'privacy',
        h: 'Riêng tư',
        p: [
          'Hình camera không rời máy bạn. Chi tiết những gì được giữ trên máy và cách xoá có trong Chính sách riêng tư.',
        ],
        links: [{ to: 'privacy', text: 'Chính sách riêng tư' }],
      },
      {
        id: 'licences',
        h: 'Giấy phép của bên thứ ba',
        p: [
          'Mã nguồn của ứng dụng theo giấy phép MIT. Phần mềm, dữ liệu và tài liệu khoa học của bên thứ ba mà ứng dụng dùng được ghi cùng giấy phép của chúng ở trang Nguồn dữ liệu. Toàn văn các giấy phép, thông báo bản quyền và tệp NOTICE đi kèm ứng dụng có ở trang Giấy phép.',
        ],
        links: [
          { to: 'sources', text: 'Nguồn dữ liệu' },
          { to: 'licences', text: 'Giấy phép' },
        ],
      },
      {
        id: 'changes',
        h: 'Thay đổi và liên hệ',
        p: [
          'Khi điều khoản thay đổi, ngày cập nhật ở đầu trang sẽ đổi theo. Câu hỏi hoặc góp ý: mở một issue trên trang GitHub của dự án.',
        ],
        links: [{ to: 'issues', text: 'Trang issues của dự án trên GitHub' }],
      },
    ],
  },
  en: {
    title: 'Terms of use',
    updatedLabel: 'Last updated',
    intro:
      'By using Gym for Everyone you agree to the terms below. Please read them, especially the part about your health.',
    sections: [
      {
        id: 'what',
        h: 'What the app does',
        p: [
          'Gym for Everyone is a free, open-source (MIT licence) home-workout coach. It uses the camera to estimate your pose, count reps, time holds and give form cues, with a Vietnamese voice. All processing runs on your device.',
        ],
      },
      {
        id: 'health',
        h: 'Your health',
        p: [
          'The app does not replace a doctor, a physiotherapist or a qualified trainer. You decide whether to exercise and how hard. Train within your ability, in a space that is large enough, on a floor that is not slippery, with nothing to trip over or hit.',
          'Before your first camera workout the app asks a few health questions. If you answer “yes” to any of them, talk to a doctor or physiotherapist first. If you go on anyway, you confirm that you understand and take responsibility.',
        ],
      },
      {
        id: 'age',
        h: 'Age',
        p: [
          'The app is for people aged 16 and over. Anyone under 16 may use it only with a parent’s or guardian’s consent and supervision.',
        ],
      },
      {
        id: 'accuracy',
        h: 'Accuracy',
        p: [
          'Reps, hold times, form cues, load figures and suggestions for the next workout are automatic estimates. The project does not guarantee that they are correct, complete or right for you.',
        ],
      },
      {
        id: 'liability',
        h: 'No warranty and limitation of liability',
        p: [
          'The app is provided free of charge, “as is”, without any warranty. To the extent the law allows, the people who make the project are not liable for any injury, damage or loss that arises from using the app. This does not limit any right that the law does not allow to be excluded, including your rights as a consumer.',
        ],
      },
      {
        id: 'privacy',
        h: 'Privacy',
        p: [
          'Camera images never leave your device. What is kept on the device and how to delete it is in the Privacy policy.',
        ],
        links: [{ to: 'privacy', text: 'Privacy policy' }],
      },
      {
        id: 'licences',
        h: 'Third-party licences',
        p: [
          'The app’s source code is under the MIT licence. Third-party software, data and scientific sources used by the app are listed with their licences on the Data sources page. The full licence texts, copyright notices and NOTICE files that come with the app are on the Licences page.',
        ],
        links: [
          { to: 'sources', text: 'Data sources' },
          { to: 'licences', text: 'Licences' },
        ],
      },
      {
        id: 'changes',
        h: 'Changes and contact',
        p: [
          'When these terms change, the date at the top changes with them. Questions or feedback: open an issue on the project’s GitHub page.',
        ],
        links: [{ to: 'issues', text: 'The project’s issues page on GitHub' }],
      },
    ],
  },
};

/** "02/01/2027" or "2 January 2027". */
export function legalDate(locale: Locale): string {
  const [y, m, d] = LEGAL_UPDATED.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  if (locale === 'vi')
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${d} ${months[m - 1]} ${y}`;
}
