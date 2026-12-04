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

  'language.vi': 'Tiếng Việt',
  'language.en': 'English',

  'camera.permissionRequired':
    'Camera permission is needed for pose detection.',
  'camera.grantPermission': 'Grant camera permission',
  'camera.noDevice': 'No camera device found.',
  'camera.switch': 'Switch camera',
  'camera.chooseExercise': 'Pick an exercise to test',
  'camera.loadingEngine': 'Loading pose engine...',
  'camera.positionPhone':
    'Keep the phone still and step back so your whole body is visible.',
  'camera.start': 'Start ({{reps}} reps)',
  'camera.loading': 'Loading...',
  'camera.getReady': 'Get ready',
  'camera.holdStill': 'Hold still...',
  'camera.cancel': 'Cancel',
  'camera.getInPosition': 'Get in position!',
  'camera.reps': 'REPS',
  'camera.phaseDown': '↓ DOWN',
  'camera.phaseUp': '↑ UP',
  'camera.stop': 'Stop',
  'camera.backInFrame': 'Get back in frame!',
  'camera.backInPosition': 'Get back into position',
  'camera.sessionComplete': 'Set complete',
  'camera.totalReps': 'Total reps',
  'camera.duration': 'Duration',
  'camera.avgRep': 'Avg rep time',
  'camera.formScore': 'Form score',
  'camera.formIssues': 'Form issues:',
  'camera.anotherSet': 'Do another set',
  'camera.seconds': '{{value}} s',
  'camera.scoreOutOf100': '{{value}}/100',

  'exercise.squat': 'Squat',
  'exercise.pushup': 'Push-up',
  'exercise.bicepCurl': 'Bicep curl',

  'framing.noPerson': 'Step into frame',
  'framing.moveLeft': 'Move left',
  'framing.moveRight': 'Move right',
  'framing.turnSideways': 'Turn sideways',
  'framing.faceCamera': 'Face the camera',
  'framing.tooFar': 'Move closer to the camera',
  'framing.getIntoPushup': 'Get into push-up position',
  'framing.getIntoPosition': 'Get into the start position',
  'framing.ready': 'Ready',
};
