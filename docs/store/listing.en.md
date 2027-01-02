# Google Play store listing — English (en-US)

R35. Copy each `text` block into Play Console → Grow users → Store presence → Main store listing, as the English (United
States) translation (Vietnamese is the default language: [listing.vi.md](listing.vi.md)). The checks a machine can make
(lengths, no emoji, no ranking or promotional wording, the medical disclaimer) are kept by
`apps/web-demo/src/__tests__/store.test.ts`. Where each sentence comes from: [README.md](README.md) section 3.

## App name (30 characters at most)

<!-- play:title -->

```text
Gym for Everyone
```

## Short description (80 characters at most)

<!-- play:short -->

```text
Home workouts: the camera counts reps and cues form, a coach speaks Vietnamese.
```

## Full description (4000 characters at most)

<!-- play:full -->

```text
Gym for Everyone is an open-source home-workout coach for busy people who want to train with little or no equipment. Prop up your phone where the app shows you: the camera follows your pose, counts reps and gives form cues, and a virtual coach speaks Vietnamese.

What it does
• Guided workouts: pick an exercise and the number of sets, see where to put the phone, check the framing, 3-2-1, train, rest between sets, summary.
• Counts squats and push-ups, times the plank. One message at a time, safety first; a form correction gives the measurement and the target.
• A Vietnamese coach voice counts each rep, encourages mid-set and calls the rest. The app opens in Vietnamese; switch to English at the top of the page. In English the coach's lines appear as text, with no voice.
• A squat lesson before you train: the reference movement redrawn by the avatar from four sides, the muscles, and what the camera can see. The reference movement is built by geometry and has not been reviewed by a coach yet.
• Two single-leg knee exercises (single-leg squat, step-down), marked experimental.
• Watch a 5-squat sample workout with no camera.
• Pause, rest longer, end early or say that something hurts at any time; what you did is kept.
• A result card and an avatar clip drawn from joint positions, with no camera image; you choose whether to share or save them.
• The workout history is kept on the phone only, and only if you choose to keep it.

Privacy
• No account, no sign-in, no ads, no analytics.
• Camera images are processed only in the phone's memory to find the position of your joints: never stored, never sent anywhere.
• Works without a connection: the screens, the voice and the pose model are inside the app.
• No cloud backup. The "Delete all your data on this page" button on the Privacy page deletes everything the app keeps on the phone.
• Free and open source under the MIT licence.

Your health
Gym for Everyone is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. Reps, hold times and cues are estimates from the camera and can be wrong, especially in poor light, when you are partly hidden or when the phone is at an angle. Before your first camera workout the app asks a few health questions. Ask a doctor before you start if you have a health condition, are pregnant, were recently injured or recently had surgery. Stop at once if you feel pain, dizziness, chest tightness or shortness of breath, and seek medical help if it does not go away with rest. The app is for people aged 16 and over.

What you need
Android 8.0 or later and Android System WebView 100 or later. A front camera for counting; without a camera you can still watch the sample workout and the lesson. Some free floor space, about 2–3 m from the phone.
```

## Release notes 0.9.0 (500 characters at most)

Paste between `<en-US>` and `</en-US>` in the release notes box (Play Console Help 9859348).

<!-- play:releaseNotes -->

```text
First test release on Android.
• Guided workouts for squat, push-up and plank; two single-leg knee exercises, marked experimental.
• The camera counts reps and gives form cues, processed on the phone.
• Vietnamese coach voice.
• Works offline, no account.
• Share or save a result card with no camera image.
```

## Graphics

Files in [`graphics/`](graphics/), made by `apps/web-demo/scripts/store-graphics.ts` ([README.md](README.md) section 4):
icon `icon-512.png`, feature graphic `feature-en.png`, phone screenshots `phone-en-*.png` (upload in number order).
Category, website and privacy link: as in [listing.vi.md](listing.vi.md).
