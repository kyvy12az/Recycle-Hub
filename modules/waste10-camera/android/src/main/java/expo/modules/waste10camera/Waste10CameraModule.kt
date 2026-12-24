package expo.modules.waste10camera

import android.content.Context
import android.view.ViewGroup
import android.widget.LinearLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class Waste10CameraModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Waste10Camera")

    View(Waste10CameraView::class) {
      Events("onScannerState", "onScannerFrame", "onObjectSelected")

      OnViewDestroys { view: Waste10CameraView ->
        view.setScannerActive(false)
      }

      Prop("active") { view: Waste10CameraView, active: Boolean? ->
        view.setScannerActive(active == true)
      }

      Prop("debugFrames") { view: Waste10CameraView, enabled: Boolean? ->
        view.setDebugFrames(enabled == true)
      }
    }
  }
}

class Waste10CameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  private val onScannerState by EventDispatcher<Map<String, Any>>()
  private val onObjectSelected by EventDispatcher<Map<String, Any>>()
  private val onScannerFrame by EventDispatcher<Map<String, Any>>()
  private val preview = CameraSurface(
    context,
    object : CameraSurface.Listener {
      override fun state(phase: String, message: String) {
        if (isAttachedToWindow) onScannerState(mapOf("phase" to phase, "message" to message))
      }

      override fun objectSelected(label: String) {
        if (isAttachedToWindow) onObjectSelected(mapOf("label" to label))
      }

      override fun frame(payload: String) {
        if (isAttachedToWindow) onScannerFrame(mapOf("json" to payload))
      }
    }
  )

  init {
    addView(preview, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  fun setScannerActive(active: Boolean) = preview.setRequestedActive(active)
  fun setDebugFrames(enabled: Boolean) = preview.setDebugFrames(enabled)
}
