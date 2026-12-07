package expo.modules.artryon

import android.content.Context
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Camera
import com.google.ar.core.Pose
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.CameraNotAvailableException
import com.google.ar.core.exceptions.UnavailableException

/** How many garments can be loaded together (`ArCapabilities.maxLoadedModels`). */
internal const val MAX_LOADED_MODELS = 6

/** `ArStartOptions.frameStatsIntervalMs` is "at least 250". */
internal const val MIN_FRAME_STATS_INTERVAL_MS = 250L

/** Clipping planes of the camera that draws the models, in metres. */
internal const val NEAR_METRES = 0.05f
internal const val FAR_METRES = 100f

/** A model file larger than this is refused instead of read into memory. */
internal const val MAX_MODEL_BYTES = 64L * 1024 * 1024

/** `ArCoreApk.checkAvailability` can answer "still checking"; ask again for at most this long. */
private const val AVAILABILITY_TIMEOUT_MS = 3_000L
private const val AVAILABILITY_RETRY_MS = 200L

/** Blocks the calling thread for up to three seconds; never call it from the GL or UI thread. */
internal fun awaitArAvailability(context: Context): ArCoreApk.Availability {
  val deadline = System.nanoTime() + AVAILABILITY_TIMEOUT_MS * 1_000_000
  var availability = ArCoreApk.getInstance().checkAvailability(context)
  while (availability.isTransient && System.nanoTime() < deadline) {
    Thread.sleep(AVAILABILITY_RETRY_MS)
    availability = ArCoreApk.getInstance().checkAvailability(context)
  }
  return availability
}

/**
 * Maps ARCore's tracking onto the bridge's own set (`docs/AR_BRIDGE.md` section 2).
 *
 * A paused camera that names a cause (motion, light, features) is `LIMITED`: tracking comes back by
 * itself. A paused camera with no cause, `BAD_STATE` or `CAMERA_UNAVAILABLE` is `NOT_TRACKING` while
 * `INITIALIZING`, because the bridge has no reason for those and ARCore reports them mostly at start.
 */
internal fun mapTracking(camera: Camera): Pair<ArTrackingState, ArTrackingReason> =
  when (camera.trackingState) {
    TrackingState.TRACKING -> ArTrackingState.TRACKING to ArTrackingReason.NONE
    TrackingState.PAUSED -> when (camera.trackingFailureReason) {
      TrackingFailureReason.EXCESSIVE_MOTION -> ArTrackingState.LIMITED to ArTrackingReason.EXCESSIVE_MOTION
      TrackingFailureReason.INSUFFICIENT_LIGHT -> ArTrackingState.LIMITED to ArTrackingReason.INSUFFICIENT_LIGHT
      TrackingFailureReason.INSUFFICIENT_FEATURES -> ArTrackingState.LIMITED to ArTrackingReason.INSUFFICIENT_FEATURES
      else -> ArTrackingState.NOT_TRACKING to ArTrackingReason.INITIALIZING
    }
    else -> ArTrackingState.NOT_TRACKING to ArTrackingReason.NONE
  }

/** Turns what ARCore, Filament or the file system threw into the error the JS side expects. */
internal fun toArException(error: Throwable): ArException = when (error) {
  is ArException -> error
  is CameraNotAvailableException ->
    ArException(ArErrorCode.CAMERA_UNAVAILABLE, "The camera is in use by another app or cannot be opened.", error)
  is UnavailableException ->
    ArException(ArErrorCode.UNSUPPORTED, "Google Play Services for AR is missing, outdated or not supported.", error)
  is SecurityException ->
    ArException(ArErrorCode.CAMERA_PERMISSION_DENIED, "The camera permission was refused.", error)
  else -> ArException(ArErrorCode.SESSION_FAILED, error.message ?: error.javaClass.simpleName, error)
}

/** Where a placed model gets its pose from. Plane placement uses an ARCore anchor; another source can follow. */
internal interface NodeAnchor {
  val isTracking: Boolean
  val pose: Pose
  fun detach()
}

internal class ArCoreNodeAnchor(private val anchor: com.google.ar.core.Anchor) : NodeAnchor {
  override val isTracking: Boolean get() = anchor.trackingState == TrackingState.TRACKING
  override val pose: Pose get() = anchor.pose
  override fun detach() = anchor.detach()
}

/** What the controller needs from the view that owns the GL thread. Blocks run in the order queued. */
internal interface ArSurface {
  val widthPx: Int
  val heightPx: Int
  val displayRotation: Int
  val refreshRateHz: Float
  fun runOnGlThread(block: () -> Unit)

  /** Runs [block] on the GL thread and waits (bounded) for it: teardown the UI thread must not outrun. */
  fun runOnGlThreadBlocking(block: () -> Unit)

  /** Stops and restarts the GL thread's drawing loop; asynchronous and safe to call from the GL thread. */
  fun pauseRendering()
  fun resumeRendering()
}

/** Counts frames over a window and reports how many the renderer missed. Called once per frame. */
internal class FrameStatsTracker(private val windowMs: Long, refreshRateHz: Float) {
  private val frameBudgetNs = (1_000_000_000.0 / refreshRateHz.coerceAtLeast(30f)).toLong()
  private var windowStartNs = 0L
  private var lastFrameNs = 0L
  private var frames = 0
  private var dropped = 0

  /** Returns the stats of a window when one closes, else null. */
  fun onFrame(nowNs: Long): Map<String, Any?>? {
    if (windowStartNs == 0L) windowStartNs = nowNs
    if (lastFrameNs != 0L) {
      val gap = nowNs - lastFrameNs
      if (gap > frameBudgetNs * 3 / 2) dropped += (gap / frameBudgetNs).toInt() - 1
    }
    lastFrameNs = nowNs
    frames++
    val elapsedMs = (nowNs - windowStartNs) / 1_000_000
    if (elapsedMs < windowMs) return null
    val stats = mapOf(
      "framesPerSecond" to frames * 1000.0 / elapsedMs,
      "droppedFrames" to dropped,
      "windowMs" to elapsedMs.toInt(),
    )
    windowStartNs = nowNs
    frames = 0
    dropped = 0
    return stats
  }
}
