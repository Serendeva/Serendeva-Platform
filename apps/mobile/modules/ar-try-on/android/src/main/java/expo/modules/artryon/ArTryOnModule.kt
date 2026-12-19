package expo.modules.artryon

import com.google.ar.core.ArCoreApk
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Must equal `AR_BRIDGE_VERSION` in `src/native/ar/types.ts`; a jest test compares the two. */
const val AR_BRIDGE_VERSION = 1

/** Must equal `AR_NATIVE_MODULE_NAME` in `src/native/ar/types.ts`; the view looks the module up by it. */
internal const val AR_MODULE_NAME = "ArTryOn"

class ArTryOnModule : Module() {
  internal lateinit var controller: ArSessionController

  override fun definition() = ModuleDefinition {
    Name(AR_MODULE_NAME)

    Constants("bridgeVersion" to AR_BRIDGE_VERSION)

    Events("sessionStateChanged", "trackingChanged", "planesChanged", "frameStats")

    OnCreate {
      controller = ArSessionController(appContext) { name, body -> sendEvent(name, body) }
    }

    // The camera is released when the app leaves the foreground, whether or not JS asked for it.
    OnActivityEntersBackground { controller.onActivityBackground() }
    OnActivityEntersForeground { controller.onActivityForeground() }

    AsyncFunction("getAvailability") {
      val context = appContext.reactContext
      if (context == null) {
        unsupported("DEVICE_UNSUPPORTED")
      } else {
        when (awaitArAvailability(context)) {
          ArCoreApk.Availability.SUPPORTED_INSTALLED -> supported()
          ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED -> unsupported(ArUnsupportedReason.SERVICES_NOT_INSTALLED.name)
          ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD -> unsupported(ArUnsupportedReason.SERVICES_UPDATE_REQUIRED.name)
          else -> unsupported(ArUnsupportedReason.DEVICE_UNSUPPORTED.name)
        }
      }
    }

    AsyncFunction("startSession") { options: StartOptions?, promise: Promise -> controller.start(options, promise) }
    AsyncFunction("pauseSession") { promise: Promise -> controller.pause(promise) }
    AsyncFunction("resumeSession") { promise: Promise -> controller.resume(promise) }
    AsyncFunction("stopSession") { promise: Promise -> controller.stop(promise) }

    AsyncFunction("loadModel") { source: ModelSource, promise: Promise -> controller.loadModel(source, promise) }
    AsyncFunction("unloadModel") { modelId: String, promise: Promise -> controller.unloadModel(modelId, promise) }

    AsyncFunction("placeModel") { request: PlaceRequest, promise: Promise -> controller.placeModel(request, promise) }
    AsyncFunction("updateNode") { nodeId: String, update: NodeUpdate, promise: Promise ->
      controller.updateNode(nodeId, update, promise)
    }
    AsyncFunction("removeNode") { nodeId: String, promise: Promise -> controller.removeNode(nodeId, promise) }

    // No props: the view only hosts the camera and the models; everything is driven by the calls above.
    View(ArTryOnView::class) {}
  }

  private fun supported(): Map<String, Any?> = mapOf(
    "isSupported" to true,
    "capabilities" to mapOf(
      "canPlaceOnPlane" to true,
      // ARCore has no body tracking (docs/AR_BRIDGE.md section 5).
      "canAnchorToBody" to false,
      "maxLoadedModels" to MAX_LOADED_MODELS,
    ),
  )

  private fun unsupported(reason: String): Map<String, Any?> =
    mapOf("isSupported" to false, "reason" to reason)
}
