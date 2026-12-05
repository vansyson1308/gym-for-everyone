package com.gymforeveryone.app

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "GymForEveryone"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {
        /**
         * Device lab (docs/adr/0005-device-lab.md): in the test build only, the
         * `gfeReplay` extra (a manifest file name in the device-lab folder)
         * opens the replay screen. Builds for users pass no launch options.
         */
        override fun getLaunchOptions(): Bundle? {
          if (!BuildConfig.GFE_TEST_BUILD) return null
          val intent = this@MainActivity.intent ?: return null
          // Firebase Test Lab game loop: scenario 1 = camera smoke (auto run),
          // scenario 2 = replay of the clips pushed with --other-files.
          if (intent.action == "com.google.intent.action.TEST_LOOP") {
            return when (intent.getIntExtra("scenario", 0)) {
              1 -> Bundle().apply { putString("gfeLoop", "smoke") }
              2 -> Bundle().apply {
                putString("gfeLoop", "replay")
                putString("gfeReplay", "manifest.json")
              }
              else -> null
            }
          }
          val replay = intent.getStringExtra("gfeReplay") ?: return null
          return Bundle().apply { putString("gfeReplay", replay) }
        }
      }
}
