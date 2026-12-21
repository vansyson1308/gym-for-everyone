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
  'settings.diagnostics': 'Nhật ký chẩn đoán',
  'settings.diagnosticsBody':
    'App ghi nhật ký kỹ thuật ngay trên máy (loại máy, phiên bản Android, cấu hình camera, tốc độ xử lý, lỗi). Không có ảnh, không có hình từ camera. Nhật ký không tự gửi đi đâu; chỉ khi bạn bấm nút dưới đây và tự chọn nơi gửi.',
  'settings.shareLog': 'Chia sẻ nhật ký',
  'settings.shareLogFailed': 'Không mở được bảng chia sẻ trên máy này.',
  'settings.shareLogSubject': 'Nhật ký Gym for Everyone',

  'language.vi': 'Tiếng Việt',
  'language.en': 'English',

  'camera.permissionRequired': 'Cần quyền camera để nhận diện tư thế.',
  'camera.grantPermission': 'Cấp quyền camera',
  'camera.noDevice': 'Không tìm thấy camera trên thiết bị.',
  'camera.switch': 'Đổi camera',
  'camera.blockedOnSource':
    'Bộ nhận diện trên máy này không thấy {{joints}}, nên chưa đếm được bài này. Hãy chọn bài khác.',
  'camera.rulesOffOnSource':
    'Máy này không thấy {{joints}}: tắt {{count}} lời nhắc form cần các điểm đó, vẫn đếm bình thường.',
  'joint.footIndex': 'mũi chân',
  'joint.heel': 'gót chân',
  'camera.chooseExercise': 'Chọn bài để thử',
  'exercise.beta': 'Thử nghiệm',
  'exercise.safetyTitle': 'An toàn trước khi tập',
  'exercise.betaNote':
    'Bài thử nghiệm: đếm rep và số đo gối là tham khảo từ camera 2D, chưa được kiểm chứng đầy đủ; không phải chẩn đoán.',
  'camera.loadingEngine': 'Đang tải bộ nhận diện tư thế...',
  'camera.positionPhone': 'Đặt điện thoại cố định, lùi lại để thấy toàn thân.',
  'camera.start': 'Bắt đầu ({{reps}} rep)',
  'camera.loading': 'Đang tải...',
  'camera.reps': 'REP',
  'camera.phaseDown': '↓ XUỐNG',
  'camera.phaseUp': '↑ LÊN',
  'camera.stop': 'Dừng',
  'camera.backInFrame': 'Quay lại khung hình!',
  'camera.backInPosition': 'Vào lại tư thế',
  'camera.viewSide': 'Hãy đặt máy nhìn nghiêng',
  'camera.viewFront': 'Hãy đặt máy ở chính diện',
  'camera.sessionComplete': 'Hoàn thành hiệp',
  'camera.totalReps': 'Tổng số rep',
  'camera.avgRep': 'Thời gian TB mỗi rep',
  'camera.formScore': 'Điểm form',
  'camera.formIssues': 'Lỗi form:',
  'camera.anotherSet': 'Tập thêm một hiệp',
  'camera.seconds': '{{value}} giây',
  'camera.scoreOutOf100': '{{value}}/100',

  'framing.noPerson': 'Bước vào khung hình',
  'framing.moveLeft': 'Dịch sang trái',
  'framing.moveRight': 'Dịch sang phải',
  'framing.turnSideways': 'Xoay người sang ngang',
  'framing.faceCamera': 'Quay mặt về phía camera',
  'framing.tooFar': 'Tiến lại gần camera hơn',
  'framing.getIntoPushup': 'Vào tư thế chống đẩy',
  'framing.getIntoPosition': 'Vào tư thế bắt đầu',
  'framing.ready': 'Sẵn sàng',

  'camera.startHold': 'Bắt đầu (giữ {{sec}} giây)',
  'camera.holdLabel': 'GIÂY',
  'camera.phaseHold': 'GIỮ',
  'camera.waitPosture': 'Vào tư thế bắt đầu, app sẽ tự đếm',
  'camera.setupView.side': 'Đặt máy nhìn ngang người bạn',
  'camera.setupView.front': 'Đặt máy đối diện bạn',
  'camera.setupHeight.floor': 'Máy đặt sát sàn, cách khoảng {{distance}} m',
  'camera.setupHeight.waist': 'Máy ngang hông, cách khoảng {{distance}} m',
  'camera.validReps': 'Rep đạt',
  'camera.partialReps': 'Rep thiếu biên độ',
  'camera.partialLive': 'Rep thiếu biên độ: {{count}}',
  'camera.pendingLive': 'Số tạm: {{count}}',
  'camera.rejectedReps': 'Rep bị loại (lỗi nguy hiểm)',
  'camera.avgRom': 'Biên độ trung bình',
  'camera.percent': '{{value}}%',
  'camera.tempo': 'Nhịp xuống / đáy / lên',
  'camera.tempoValue': '{{down}} / {{bottom}} / {{up}} giây',
  'camera.fatigue': 'Dấu hiệu mệt cuối hiệp',
  'camera.yes': 'Có',
  'camera.no': 'Không',
  'camera.heldTime': 'Thời gian giữ đúng tư thế',
  'camera.breaks': 'Số lần vỡ tư thế',
  'camera.stability': 'Độ ổn định',
  'camera.noFaults': 'Không phát hiện lỗi form.',
  'camera.faultCount': '{{cue}} ({{count}} lần)',
  'stats.title': 'Đo hiệu năng',
  'stats.model': 'Model: {{value}}',
  'stats.latency': 'Frame → sự kiện: TB {{avg}} ms · p95 {{p95}} ms',
  'stats.parts':
    'Nhận diện {{inference}} ms · chuyển luồng {{hop}} ms · core {{core}} ms',
  'stats.fps': 'Core {{core}} khung/giây · nhận diện {{detect}} khung/giây',
  'stats.rep': 'Sự kiện rep: p95 {{value}} ms ({{count}} rep)',
  'stats.sensor': 'Cảm biến → sự kiện: p95 {{value}} ms',
  'detector.mlkit': 'ML Kit nhanh (mặc định)',
  'detector.mlkit-accurate': 'ML Kit chính xác cao',
  'detector.mp-lite': 'MediaPipe lite',
  'detector.mp-full': 'MediaPipe full',
  'detector.mp-lite-gpu': 'MediaPipe lite GPU',
  'detector.mp-full-gpu': 'MediaPipe full GPU',
  'detector.mp-lite-r07': 'MediaPipe lite (bộ chuyển ảnh R07)',
  'detector.mp-full-r07': 'MediaPipe full (bộ chuyển ảnh R07)',
  'experiments.detector': 'Bộ nhận dạng tư thế',
  'experiments.detectorBody':
    'Android: bản phát hành chỉ có ML Kit nhanh (ADR-0006, ADR-0007). Bản đo đủ ứng viên cho chạm để đổi giữa ML Kit và MediaPipe. iOS: Apple Vision chỉ có một model.',
  'experiments.showStats': 'Bảng đo độ trễ trong màn camera',
  'experiments.on': 'Đang bật',
  'experiments.off': 'Đang tắt',
} as const;

export type MessageKey = keyof typeof vi;
export type Messages = Record<MessageKey, string>;
