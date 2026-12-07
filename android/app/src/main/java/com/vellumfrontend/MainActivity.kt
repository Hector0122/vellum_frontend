package com.vellumfrontend

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.core.content.IntentCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "VellumFrontend"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onNewIntent(intent: Intent) {
    shareAsView(intent)
    super.onNewIntent(intent)
    setIntent(intent)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    shareAsView(intent)
    super.onCreate(savedInstanceState)
  }

  // "Share to Vellum" arrives as ACTION_SEND with the file in EXTRA_STREAM,
  // but React Native's Linking only reports ACTION_VIEW data. Rewriting it
  // lets JS handle "Share" and "Open with" through the same Linking URL.
  private fun shareAsView(intent: Intent?) {
    if (intent?.action != Intent.ACTION_SEND) return
    val uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java) ?: return
    intent.action = Intent.ACTION_VIEW
    intent.setDataAndType(uri, intent.type)
  }
}
