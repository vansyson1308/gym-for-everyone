import type { Messages } from './vi';

export const en: Messages = {
  'app.name': 'Gym for Everyone',
  'app.tagline': 'A free virtual personal trainer for home workouts.',

  'common.back': 'Back',
  'common.comingSoon': 'Coming soon',

  'home.todayTitle': "Today's workout",
  'home.todayBody':
    'A workout player with rep counting, form scoring and a Vietnamese-speaking coach is being built.',
  'home.startWorkout': 'Start workout',
  'home.experiments': 'Experiments',
  'home.experimentsHint':
    'Technical screens to test the camera and pose detection.',
  'home.settings': 'Settings',
  'home.privacy':
    'Camera frames are processed on this device only: never stored, never uploaded.',
  'home.version': 'Version {{version}}',

  'experiments.title': 'Experiments',
  'experiments.notice':
    'These screens are technical tests, not the final workout experience.',
  'experiments.cameraDemo': 'Pose detection camera',
  'experiments.cameraDemoBody':
    'Upstream library demo: skeleton overlay, rep counting, form hints.',

  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.about': 'About',
  'settings.aboutBody':
    'Open source under the MIT license. Based on react-native-nitro-pose-exercises by Gautham495 (MIT).',
  'settings.languageNote':
    'The language choice is not saved across restarts yet.',
  'settings.diagnostics': 'Diagnostic log',
  'settings.diagnosticsBody':
    'The app keeps a technical log on this phone (device model, Android version, camera setup, processing speed, errors). No photos and no camera images. The log is never sent automatically; only when you tap the button below and choose where to send it.',
  'settings.shareLog': 'Share log',
  'settings.shareLogFailed': 'Sharing is not available on this device.',
  'settings.shareLogSubject': 'Gym for Everyone log',

  'language.vi': 'Tiếng Việt',
  'language.en': 'English',

  'camera.permissionRequired':
    'Camera permission is needed for pose detection.',
  'camera.grantPermission': 'Grant camera permission',
  'camera.noDevice': 'No camera device found.',
  'camera.switch': 'Switch camera',
  'camera.blockedOnSource':
    "This phone's pose detector cannot see the {{joints}}, so it cannot count this exercise yet. Pick another one.",
  'camera.rulesOffOnSource':
    'This phone cannot see the {{joints}}: {{count}} form cue(s) that need them are off; counting works as usual.',
  'joint.footIndex': 'toes',
  'joint.heel': 'heels',
  'camera.chooseExercise': 'Pick an exercise to test',
  'exercise.beta': 'Experimental',
  'exercise.safetyTitle': 'Safety before you start',
  'exercise.betaNote':
    'Experimental exercise: rep counts and knee values are estimates from a 2D camera, not fully validated; not a diagnosis.',
  'camera.loadingEngine': 'Loading pose engine...',
  'camera.positionPhone':
    'Keep the phone still and step back so your whole body is visible.',
  'camera.start': 'Start ({{reps}} reps)',
  'camera.loading': 'Loading...',
  'camera.reps': 'REPS',
  'camera.phaseDown': '↓ DOWN',
  'camera.phaseUp': '↑ UP',
  'camera.stop': 'Stop',
  'camera.backInFrame': 'Get back in frame!',
  'camera.backInPosition': 'Get back into position',
  'camera.viewSide': 'Place the phone to see you from the side',
  'camera.viewFront': 'Place the phone in front of you',
  'camera.sessionComplete': 'Set complete',
  'camera.totalReps': 'Total reps',
  'camera.avgRep': 'Avg rep time',
  'camera.formScore': 'Form score',
  'camera.formIssues': 'Form issues:',
  'camera.anotherSet': 'Do another set',
  'camera.seconds': '{{value}} s',
  'camera.scoreOutOf100': '{{value}}/100',

  'framing.noPerson': 'Step into frame',
  'framing.moveLeft': 'Move left',
  'framing.moveRight': 'Move right',
  'framing.turnSideways': 'Turn sideways',
  'framing.faceCamera': 'Face the camera',
  'framing.tooFar': 'Move closer to the camera',
  'framing.getIntoPushup': 'Get into push-up position',
  'framing.getIntoPosition': 'Get into the start position',
  'framing.ready': 'Ready',

  'camera.startHold': 'Start (hold {{sec}} s)',
  'camera.holdLabel': 'SEC',
  'camera.phaseHold': 'HOLD',
  'camera.waitPosture':
    'Get into the start position; counting starts by itself',
  'camera.setupView.side': 'Place the phone to your side',
  'camera.setupView.front': 'Place the phone facing you',
  'camera.setupHeight.floor': 'Phone on the floor, about {{distance}} m away',
  'camera.setupHeight.waist':
    'Phone at waist height, about {{distance}} m away',
  'camera.validReps': 'Good reps',
  'camera.partialReps': 'Partial range reps',
  'camera.partialLive': 'Partial range: {{count}}',
  'camera.pendingLive': 'Provisional: {{count}}',
  'camera.rejectedReps': 'Rejected reps (unsafe form)',
  'camera.avgRom': 'Average range of motion',
  'camera.percent': '{{value}}%',
  'camera.tempo': 'Tempo down / bottom / up',
  'camera.tempoValue': '{{down}} / {{bottom}} / {{up}} s',
  'camera.fatigue': 'Signs of fatigue late in the set',
  'camera.yes': 'Yes',
  'camera.no': 'No',
  'camera.heldTime': 'Time held in position',
  'camera.breaks': 'Position breaks',
  'camera.stability': 'Stability',
  'camera.noFaults': 'No form issues detected.',
  'camera.faultCount': '{{cue}} ({{count}}×)',
  'stats.title': 'Performance',
  'stats.model': 'Model: {{value}}',
  'stats.latency': 'Frame → event: avg {{avg}} ms · p95 {{p95}} ms',
  'stats.parts':
    'Detector {{inference}} ms · thread hop {{hop}} ms · core {{core}} ms',
  'stats.fps': 'Core {{core}} fps · detector {{detect}} fps',
  'stats.rep': 'Rep events: p95 {{value}} ms ({{count}} reps)',
  'stats.sensor': 'Sensor → event: p95 {{value}} ms',
  'detector.mlkit': 'ML Kit fast (default)',
  'detector.mlkit-accurate': 'ML Kit high accuracy',
  'detector.mp-lite': 'MediaPipe lite',
  'detector.mp-full': 'MediaPipe full',
  'detector.mp-lite-gpu': 'MediaPipe lite GPU',
  'detector.mp-full-gpu': 'MediaPipe full GPU',
  'detector.mp-lite-r07': 'MediaPipe lite (R07 converter)',
  'detector.mp-full-r07': 'MediaPipe full (R07 converter)',
  'experiments.detector': 'Pose detector',
  'experiments.detectorBody':
    'Android: the release build has ML Kit fast only (ADR-0006, ADR-0007). A build with every candidate lets you tap to switch between ML Kit and MediaPipe. iOS: Apple Vision has a single model.',
  'experiments.showStats': 'Latency panel in the camera screen',
  'experiments.on': 'On',
  'experiments.off': 'Off',
};
