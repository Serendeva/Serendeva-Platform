package expo.modules.artryon

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

// The names below mirror src/native/ar/types.ts (docs/AR_BRIDGE.md). A jest test reads this file and
// fails if a name is added, removed or renamed on one side only.

/** `AR_ERROR_CODES`. */
enum class ArErrorCode {
  UNSUPPORTED,
  SESSION_NOT_STARTED,
  SESSION_ALREADY_STARTED,
  VIEW_NOT_MOUNTED,
  CAMERA_PERMISSION_DENIED,
  CAMERA_UNAVAILABLE,
  MODEL_LOAD_FAILED,
  MODEL_LIMIT_REACHED,
  MODEL_NOT_LOADED,
  NODE_NOT_FOUND,
  NO_SURFACE_FOUND,
  BODY_ANCHOR_UNSUPPORTED,
  SESSION_FAILED,
}

/** `ArSessionState`. */
enum class ArSessionState { IDLE, STARTING, RUNNING, PAUSED, FAILED }

/** `ArTrackingState`. */
enum class ArTrackingState { NOT_TRACKING, LIMITED, TRACKING }

/** `ArTrackingReason`. */
enum class ArTrackingReason {
  NONE,
  INITIALIZING,
  EXCESSIVE_MOTION,
  INSUFFICIENT_LIGHT,
  INSUFFICIENT_FEATURES,
}

/** `AR_UNSUPPORTED_REASONS` that a device can report (the other two are produced by the JS side). */
enum class ArUnsupportedReason {
  DEVICE_UNSUPPORTED,
  SERVICES_NOT_INSTALLED,
  SERVICES_UPDATE_REQUIRED,
}

/** Rejects a bridge call; JS sees `code` as one of `AR_ERROR_CODES`. */
class ArException(val errorCode: ArErrorCode, message: String, cause: Throwable? = null) :
  CodedException(errorCode.name, message, cause)

// ---- Arguments (the shapes of `ArStartOptions`, `ArModelSource`, `ArPlaceRequest`, `ArNodeUpdate`) ----

class StartOptions : Record {
  @Field val frameStatsIntervalMs: Int? = null
}

class ModelSource : Record {
  @Field val modelId: String = ""
  @Field val uri: String = ""
}

class ScreenPoint : Record {
  @Field val x: Float = 0f
  @Field val y: Float = 0f
}

class AnchorRequest : Record {
  @Field val kind: String = ""
  @Field val screenPoint: ScreenPoint? = null
  @Field val region: String? = null
}

class PlaceRequest : Record {
  @Field val modelId: String = ""
  @Field val anchor: AnchorRequest = AnchorRequest()
  @Field val uniformScale: Float? = null
  @Field val yawDegrees: Float? = null
}

class NodeUpdate : Record {
  @Field val uniformScale: Float? = null
  @Field val yawDegrees: Float? = null
  @Field val isVisible: Boolean? = null
}
