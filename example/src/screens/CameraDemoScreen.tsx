/**
 * Upstream camera demo (react-native-nitro-pose-exercises, MIT), kept under
 * "Thử nghiệm" so the product owner can check pose detection on a real phone.
 * Form feedback messages still come from the native library in English; they
 * are replaced when exercise logic moves to packages/core in M1.
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import {
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import {
  BICEP_CURL_CONFIG,
  nitroPoseExercises,
  PUSHUP_CONFIG,
  SQUAT_CONFIG,
  type ExerciseConfig,
  type ExercisePhase,
  type FormFeedback,
  type RepData,
  type SessionResult,
} from 'react-native-nitro-pose-exercises';
import { SkeletonCameraView } from '../camera-demo/SkeletonCameraView';
import { styles } from '../camera-demo/camera-styles';
import { getFramingStatus } from '../camera-demo/framing';
import { useI18n, type MessageKey } from '../i18n';

type AppPhase = 'setup' | 'positioning' | 'countdown' | 'active' | 'results';

type DemoExercise = {
  id: string;
  label: MessageKey;
  config: ExerciseConfig;
  floorPose: boolean;
};

const DEMO_EXERCISES: DemoExercise[] = [
  {
    id: 'squat',
    label: 'exercise.squat',
    config: SQUAT_CONFIG,
    floorPose: false,
  },
  {
    id: 'pushup',
    label: 'exercise.pushup',
    config: PUSHUP_CONFIG,
    floorPose: true,
  },
  {
    id: 'bicepCurl',
    label: 'exercise.bicepCurl',
    config: BICEP_CURL_CONFIG,
    floorPose: false,
  },
];

const TARGET_REPS = 10;

export function CameraDemoScreen({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { hasPermission, requestPermission } = useCameraPermission();

  // ─── Camera State ───────────────────────────────────────────
  const [cameraPosition, setCameraPosition] = useState<'front' | 'back'>(
    'front'
  );
  const device = useCameraDevice(cameraPosition);

  // ─── App State ──────────────────────────────────────────────
  const [exercise, setExercise] = useState<DemoExercise>(DEMO_EXERCISES[0]!);
  const [appPhase, setAppPhase] = useState<AppPhase>('setup');
  const [repCount, setRepCount] = useState(0);
  const [currentPhase, setCurrentPhase] = useState<ExercisePhase>('unknown');
  // Native feedback text (English) or a translated status message.
  const [formMessage, setFormMessage] = useState('');
  const [countdownValue, setCountdownValue] = useState(3);
  const [sessionResult, setSessionResult] = useState<SessionResult | null>(
    null
  );
  const [isInitialized, setIsInitialized] = useState(false);
  const [isInPosition, setIsInPosition] = useState(false);
  const [framingHint, setFramingHint] =
    useState<MessageKey>('framing.noPerson');

  // ─── Posture Readiness Polling ──────────────────────────────
  useEffect(() => {
    if (appPhase !== 'positioning') return;

    const interval = setInterval(() => {
      try {
        const lms = nitroPoseExercises.landmarks;
        const framing = getFramingStatus(lms, exercise.config.cameraAngle, {
          floorPose: exercise.floorPose,
        });

        if (!framing.ready) {
          setFramingHint(framing.hint);
          setIsInPosition(false);
          return;
        }

        if (nitroPoseExercises.isReady()) {
          setFramingHint('framing.ready');
          setIsInPosition(true);
        } else {
          setFramingHint(
            exercise.floorPose
              ? 'framing.getIntoPushup'
              : 'framing.getIntoPosition'
          );
          setIsInPosition(false);
        }
      } catch {
        setIsInPosition(false);
      }
    }, 300);

    return () => clearInterval(interval);
  }, [appPhase, exercise]);

  useEffect(() => {
    if (appPhase !== 'positioning' || !isInPosition) return;

    let tick: ReturnType<typeof setInterval> | undefined;
    // Stay in position briefly before the countdown — avoids false triggers.
    const timer = setTimeout(() => {
      setAppPhase('countdown');
      setCountdownValue(3);

      let count = 3;
      tick = setInterval(() => {
        count -= 1;
        setCountdownValue(count);
        if (count <= 0) {
          if (tick) clearInterval(tick);
          setAppPhase('active');
        }
      }, 1000);
    }, 500);

    return () => {
      clearTimeout(timer);
    };
  }, [appPhase, isInPosition]);

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  // ─── Initialize Pose Engine ─────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        await nitroPoseExercises.initialize('');
        if (!cancelled) setIsInitialized(true);
      } catch (error) {
        console.error('Failed to initialize pose engine:', error);
      }
    }

    init();

    return () => {
      cancelled = true;
      try {
        nitroPoseExercises.release();
      } catch {}
    };
  }, []);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      nitroPoseExercises.loadExercise(exercise.config);
    } catch (error) {
      console.error('Failed to load exercise:', error);
    }
  }, [isInitialized, exercise]);

  // ─── Callbacks ──────────────────────────────────────────────
  useEffect(() => {
    if (!isInitialized) return;

    nitroPoseExercises.onRepComplete = (data: RepData) => {
      setRepCount(data.repNumber);
    };

    nitroPoseExercises.onPhaseChange = (phase: ExercisePhase) => {
      setCurrentPhase(phase);
    };

    nitroPoseExercises.onFormFeedback = (feedback: FormFeedback) => {
      setFormMessage(feedback.message);
      setTimeout(() => setFormMessage(''), 3000);
    };

    nitroPoseExercises.onPoseLost = () => {
      setFormMessage(t('camera.backInFrame'));
    };

    nitroPoseExercises.onPoseRegained = () => {
      setFormMessage('');
    };

    nitroPoseExercises.onPostureLost = () => {
      setFormMessage(t('camera.backInPosition'));
    };

    nitroPoseExercises.onPostureRegained = () => {
      setFormMessage('');
    };

    nitroPoseExercises.onSessionComplete = (result: SessionResult) => {
      setSessionResult(result);
      setAppPhase('results');
    };
  }, [isInitialized, t]);

  // ─── Actions ────────────────────────────────────────────────
  const toggleCamera = useCallback(() => {
    setCameraPosition((prev) => (prev === 'front' ? 'back' : 'front'));
  }, []);

  const startSession = useCallback(() => {
    if (!isInitialized) return;

    setRepCount(0);
    setCurrentPhase('unknown');
    setFormMessage('');
    setSessionResult(null);
    setIsInPosition(false);
    setAppPhase('positioning');

    nitroPoseExercises.startSession(TARGET_REPS, 0); // countdown handled in JS
  }, [isInitialized]);

  const stopSession = useCallback(() => {
    nitroPoseExercises.stopSession();
  }, []);

  const resetSession = useCallback(() => {
    try {
      nitroPoseExercises.stopSession();
    } catch {}
    setRepCount(0);
    setCurrentPhase('unknown');
    setFormMessage('');
    setSessionResult(null);
    setAppPhase('setup');
  }, []);

  const backButton = (
    <Pressable
      accessibilityRole="button"
      onPress={onBack}
      style={styles.iconButton}
    >
      <Text style={styles.stopButtonText}>{`‹ ${t('common.back')}`}</Text>
    </Pressable>
  );

  // ─── Render Guards ──────────────────────────────────────────
  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.messageText}>{t('camera.permissionRequired')}</Text>
        <TouchableOpacity style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>{t('camera.grantPermission')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
          <Text style={styles.stopButtonText}>{t('common.back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.container}>
        <Text style={styles.messageText}>{t('camera.noDevice')}</Text>
        <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
          <Text style={styles.stopButtonText}>{t('common.back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Render ─────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <SkeletonCameraView
        device={device}
        isActive={appPhase !== 'results'}
        cameraPosition={cameraPosition}
      />

      <View style={styles.overlay}>
        {appPhase !== 'results' && (
          <View style={styles.topButtons}>
            {appPhase === 'setup' ? backButton : <View />}
            <TouchableOpacity style={styles.iconButton} onPress={toggleCamera}>
              <Text style={styles.stopButtonText}>{t('camera.switch')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {appPhase === 'positioning' && (
          <View style={styles.positioningContainer}>
            <Text style={styles.positioningTitle}>
              {isInPosition ? t('camera.holdStill') : t('camera.getReady')}
            </Text>
            <Text style={styles.subtitleText}>{t(framingHint)}</Text>
            <View
              style={[
                styles.readinessIndicator,
                isInPosition && styles.readinessIndicatorReady,
              ]}
            />
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={resetSession}
            >
              <Text style={styles.stopButtonText}>{t('camera.cancel')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {appPhase === 'setup' && (
          <View style={styles.setupContainer}>
            <Text style={styles.titleText}>{t(exercise.label)}</Text>
            <Text style={styles.subtitleText}>
              {isInitialized
                ? t('camera.positionPhone')
                : t('camera.loadingEngine')}
            </Text>
            <Text style={styles.subtitleText}>
              {t('camera.chooseExercise')}
            </Text>
            <View style={styles.exercisePicker}>
              {DEMO_EXERCISES.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  accessibilityState={{ selected: item.id === exercise.id }}
                  style={[
                    styles.exerciseChip,
                    item.id === exercise.id && styles.exerciseChipSelected,
                  ]}
                  onPress={() => setExercise(item)}
                >
                  <Text style={styles.exerciseChipText}>{t(item.label)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.button, !isInitialized && styles.buttonDisabled]}
              onPress={startSession}
              disabled={!isInitialized}
            >
              <Text style={styles.buttonText}>
                {isInitialized
                  ? t('camera.start', { reps: TARGET_REPS })
                  : t('camera.loading')}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {appPhase === 'countdown' && (
          <View style={styles.countdownContainer}>
            <Text style={styles.countdownText}>{countdownValue}</Text>
            <Text style={styles.subtitleText}>{t('camera.getInPosition')}</Text>
          </View>
        )}

        {appPhase === 'active' && (
          <>
            <View style={styles.repContainer}>
              <Text style={styles.repCount}>{repCount}</Text>
              <Text style={styles.repLabel}>{t('camera.reps')}</Text>
            </View>

            <View style={styles.phaseContainer}>
              <View
                style={[
                  styles.phaseIndicator,
                  currentPhase === 'down' ? styles.phaseDown : styles.phaseUp,
                ]}
              />
              <Text style={styles.phaseText}>
                {currentPhase === 'down'
                  ? t('camera.phaseDown')
                  : t('camera.phaseUp')}
              </Text>
            </View>

            {formMessage !== '' && (
              <View style={styles.feedbackContainer}>
                <Text style={styles.feedbackText}>{formMessage}</Text>
              </View>
            )}

            <TouchableOpacity style={styles.stopButton} onPress={stopSession}>
              <Text style={styles.stopButtonText}>{t('camera.stop')}</Text>
            </TouchableOpacity>
          </>
        )}

        {appPhase === 'results' && sessionResult && (
          <View style={styles.resultsContainer}>
            <Text style={styles.titleText}>{t('camera.sessionComplete')}</Text>

            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>{t('camera.totalReps')}</Text>
              <Text style={styles.resultValue}>{sessionResult.totalReps}</Text>
            </View>

            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>{t('camera.duration')}</Text>
              <Text style={styles.resultValue}>
                {t('camera.seconds', {
                  value: (sessionResult.totalDurationMs / 1000).toFixed(1),
                })}
              </Text>
            </View>

            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>{t('camera.avgRep')}</Text>
              <Text style={styles.resultValue}>
                {t('camera.seconds', {
                  value: (sessionResult.averageRepDurationMs / 1000).toFixed(1),
                })}
              </Text>
            </View>

            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>{t('camera.formScore')}</Text>
              <Text style={styles.resultValue}>
                {t('camera.scoreOutOf100', {
                  value: sessionResult.averageFormScore.toFixed(0),
                })}
              </Text>
            </View>

            {sessionResult.formViolations.length > 0 && (
              <View style={styles.violationsContainer}>
                <Text style={styles.violationsTitle}>
                  {t('camera.formIssues')}
                </Text>
                {sessionResult.formViolations
                  .filter(
                    (v, i, arr) =>
                      arr.findIndex((x) => x.ruleName === v.ruleName) === i
                  )
                  .map((violation, index) => (
                    <Text key={index} style={styles.violationText}>
                      {`• ${violation.message}`}
                    </Text>
                  ))}
              </View>
            )}

            <TouchableOpacity style={styles.button} onPress={resetSession}>
              <Text style={styles.buttonText}>{t('camera.anotherSet')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelButton} onPress={onBack}>
              <Text style={styles.stopButtonText}>{t('common.back')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}
