/**
 * Vietnamese UI strings (default locale). Keys are the source of truth:
 * every other locale must provide exactly the same keys and placeholders.
 */
export const vi = {
  'app.name': 'Gym for Everyone',
  'app.tagline': 'PT ảo miễn phí, giúp bạn tập tại nhà với điện thoại.',

  'common.back': 'Quay lại',
  'common.comingSoon': 'Sắp có',

  'home.todayTitle': 'Buổi tập hôm nay',
  'home.todayBody':
    'Trình tập có đếm rep, chấm form và huấn luyện viên nói tiếng Việt đang được xây dựng.',
  'home.startWorkout': 'Bắt đầu tập',
  'home.experiments': 'Thử nghiệm',
  'home.experimentsHint':
    'Màn hình kỹ thuật để kiểm tra camera và nhận diện tư thế.',
  'home.settings': 'Cài đặt',
  'home.privacy':
    'Hình ảnh camera chỉ xử lý trên máy: không lưu, không gửi đi.',
  'home.version': 'Phiên bản {{version}}',

  'experiments.title': 'Thử nghiệm',
  'experiments.notice':
    'Các màn hình dưới đây dùng để kiểm tra kỹ thuật, chưa phải trải nghiệm tập chính thức.',
  'experiments.cameraDemo': 'Camera nhận diện tư thế',
  'experiments.cameraDemoBody':
    'Demo của thư viện gốc: khung xương, đếm rep, gợi ý form (gợi ý còn bằng tiếng Anh).',

  'settings.title': 'Cài đặt',
  'settings.language': 'Ngôn ngữ',
  'settings.about': 'Giới thiệu',
  'settings.aboutBody':
    'Mã nguồn mở theo giấy phép MIT. Dựa trên thư viện react-native-nitro-pose-exercises của Gautham495 (MIT).',
  'settings.languageNote':
    'Lựa chọn ngôn ngữ chưa được lưu lại khi tắt app (sẽ có ở bản sau).',

  'language.vi': 'Tiếng Việt',
  'language.en': 'English',

  'camera.permissionRequired': 'Cần quyền camera để nhận diện tư thế.',
  'camera.grantPermission': 'Cấp quyền camera',
  'camera.noDevice': 'Không tìm thấy camera trên thiết bị.',
  'camera.switch': 'Đổi camera',
  'camera.chooseExercise': 'Chọn bài để thử',
  'camera.loadingEngine': 'Đang tải bộ nhận diện tư thế...',
  'camera.positionPhone': 'Đặt điện thoại cố định, lùi lại để thấy toàn thân.',
  'camera.start': 'Bắt đầu ({{reps}} rep)',
  'camera.loading': 'Đang tải...',
  'camera.getReady': 'Chuẩn bị',
  'camera.holdStill': 'Giữ yên...',
  'camera.cancel': 'Huỷ',
  'camera.getInPosition': 'Vào tư thế!',
  'camera.reps': 'REP',
  'camera.phaseDown': '↓ XUỐNG',
  'camera.phaseUp': '↑ LÊN',
  'camera.stop': 'Dừng',
  'camera.backInFrame': 'Quay lại khung hình!',
  'camera.backInPosition': 'Vào lại tư thế',
  'camera.sessionComplete': 'Hoàn thành hiệp',
  'camera.totalReps': 'Tổng số rep',
  'camera.duration': 'Thời gian',
  'camera.avgRep': 'Thời gian TB mỗi rep',
  'camera.formScore': 'Điểm form',
  'camera.formIssues': 'Lỗi form:',
  'camera.anotherSet': 'Tập thêm một hiệp',
  'camera.seconds': '{{value}} giây',
  'camera.scoreOutOf100': '{{value}}/100',

  'exercise.squat': 'Squat',
  'exercise.pushup': 'Hít đất (push-up)',
  'exercise.bicepCurl': 'Cuốn tay (bicep curl)',

  'framing.noPerson': 'Bước vào khung hình',
  'framing.moveLeft': 'Dịch sang trái',
  'framing.moveRight': 'Dịch sang phải',
  'framing.turnSideways': 'Xoay người sang ngang',
  'framing.faceCamera': 'Quay mặt về phía camera',
  'framing.tooFar': 'Tiến lại gần camera hơn',
  'framing.getIntoPushup': 'Vào tư thế chống đẩy',
  'framing.getIntoPosition': 'Vào tư thế bắt đầu',
  'framing.ready': 'Sẵn sàng',
} as const;

export type MessageKey = keyof typeof vi;
export type Messages = Record<MessageKey, string>;
