package expo.modules.artryon

import android.Manifest
import android.net.Uri
import android.opengl.GLES20
import android.opengl.Matrix
import android.view.Surface
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import expo.modules.interfaces.permissions.PermissionsResponseListener
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID
import kotlin.math.cos
import kotlin.math.sin

private const val PLANE_KIND = "PLANE"
private const val BODY_KIND = "BODY"

/** A model that passed `loadModel`: the file's bytes are kept so each placement gets its own copy. */
internal class LoadedModel(val glb: ByteBuffer, val size: ModelSize)

/** A model placed in the world. */
internal class PlacedNode(
  val nodeId: String,
  val modelId: String,
  val anchor: NodeAnchor,
  val model: SceneAsset,
  var uniformScale: Float,
  var yawDegrees: Float,
  var isVisible: Boolean,
) {
  /** The anchor's pose turned by the yaw about the vertical axis. */
  fun worldPose(): Pose {
    val half = Math.toRadians(yawDegrees.toDouble()) / 2
    return anchor.pose.compose(Pose.makeRotation(0f, sin(half).toFloat(), 0f, cos(half).toFloat()))
  }
}

/**
 * The AR session and everything placed in it, behind the calls of `docs/AR_BRIDGE.md` section 4.
 *
 * Threads: JS calls arrive on a module thread and are handed to the GL thread of the mounted view with
 * [ArSurface.runOnGlThread]. The session, the Filament renderer, the models and the nodes are touched
 * only there, so they need no locks; [state] is the one field read from other threads.
 */
internal class ArSessionController(
  private val appContext: AppContext,
  private val emit: (name: String, body: Map<String, Any?>) -> Unit,
) {
  private val stateLock = Any()

  @Volatile private var state = ArSessionState.IDLE

  @Volatile private var surface: ArSurface? = null

  // ---- GL thread only ----
  private var session: Session? = null
  private var modelRenderer: ModelRenderer? = null
  private val cameraBackground = CameraBackgroundRenderer()
  private var isCameraTextureBound = false
  private var isGeometryDirty = true
  private var viewWidth = 0
  private var viewHeight = 0
  private var overlaySurface: Surface? = null
  private var overlayFlags = 0L
  private var lastFrame: Frame? = null
  private var lastTracking: Pair<ArTrackingState, ArTrackingReason>? = null
  private var lastPlaneCount = -1
  private var frameStats: FrameStatsTracker? = null
  private var isPausedByLifecycle = false
  private val models = LinkedHashMap<String, LoadedModel>()
  private val nodes = LinkedHashMap<String, PlacedNode>()
  private val poseMatrix = FloatArray(16)
  private val cameraMatrix = FloatArray(16)
  private val projectionMatrix = FloatArray(16)

  // ---- Wiring with the view ----

  fun attach(newSurface: ArSurface) {
    surface = newSurface
  }

  /** The view is going away: drop everything while its GL thread still runs. */
  fun detach(oldSurface: ArSurface) {
    if (surface !== oldSurface) return
    oldSurface.runOnGlThreadBlocking { teardown() }
    surface = null
  }

  /** The GL context of the view was (re)created: its camera texture and shader are new. */
  fun onGlContextCreated() {
    cameraBackground.createOnGlThread()
    isCameraTextureBound = false
    bindCameraTexture()
    isGeometryDirty = true
  }

  fun onViewSizeChanged(width: Int, height: Int) {
    GLES20.glViewport(0, 0, width, height)
    viewWidth = width
    viewHeight = height
    isGeometryDirty = true
  }

  /** The overlay surface Filament draws on appeared (non-null), changed or went away (null). */
  fun onOverlaySurface(newSurface: Surface?, flags: Long) {
    overlaySurface = newSurface
    overlayFlags = flags
    modelRenderer?.setSurface(newSurface, flags)
  }

  // ---- Calls from JS ----

  fun start(options: StartOptions?, promise: Promise) {
    if (surface == null) {
      promise.reject(ArException(ArErrorCode.VIEW_NOT_MOUNTED, "Mount the AR view before starting a session."))
      return
    }
    if (!beginStart()) {
      promise.reject(ArException(ArErrorCode.SESSION_ALREADY_STARTED, "A session is already started."))
      return
    }
    try {
      val context = appContext.reactContext
        ?: throw ArException(ArErrorCode.UNSUPPORTED, "The app context is not available.")
      if (awaitArAvailability(context) != com.google.ar.core.ArCoreApk.Availability.SUPPORTED_INSTALLED) {
        throw ArException(ArErrorCode.UNSUPPORTED, "Google Play Services for AR is missing, outdated or not supported.")
      }
      val permissions = appContext.permissions
        ?: throw ArException(ArErrorCode.SESSION_FAILED, "The permissions module is not available.")
      val intervalMs = options?.frameStatsIntervalMs?.toLong()?.coerceAtLeast(MIN_FRAME_STATS_INTERVAL_MS)
      if (permissions.hasGrantedPermissions(Manifest.permission.CAMERA)) {
        startOnGlThread(intervalMs, promise)
      } else {
        permissions.askForPermissions(
          PermissionsResponseListener {
            if (permissions.hasGrantedPermissions(Manifest.permission.CAMERA)) {
              startOnGlThread(intervalMs, promise)
            } else {
              failStart(promise, ArException(ArErrorCode.CAMERA_PERMISSION_DENIED, "The camera permission was refused."))
            }
          },
          Manifest.permission.CAMERA,
        )
      }
    } catch (error: Throwable) {
      failStart(promise, toArException(error))
    }
  }

  fun pause(promise: Promise) = onGlThread(promise) {
    requireStarted()
    pauseOnGlThread()
    null
  }

  fun resume(promise: Promise) = onGlThread(promise) {
    requireStarted()
    resumeOnGlThread()
    null
  }

  /** Safe in any state; with no view mounted there is nothing left to release. */
  fun stop(promise: Promise) {
    val target = surface
    if (target == null) {
      promise.resolve()
      return
    }
    target.runOnGlThread {
      teardown()
      promise.resolve()
    }
  }

  fun loadModel(source: ModelSource, promise: Promise) {
    // The file is read here, off the GL thread, so a large model does not stall a frame.
    val glb = try {
      requireStarted()
      readModelFile(source.uri)
    } catch (error: Throwable) {
      promise.reject(toArException(error))
      return
    }
    onGlThread(promise) {
      val renderer = requireRenderer()
      val existing = models[source.modelId]
      if (existing != null) return@onGlThread sizeMap(existing.size)
      if (models.size >= MAX_LOADED_MODELS) {
        throw ArException(ArErrorCode.MODEL_LIMIT_REACHED, "At most $MAX_LOADED_MODELS models can be loaded.")
      }
      val size = renderer.measure(glb)
      models[source.modelId] = LoadedModel(glb, size)
      mapOf("modelId" to source.modelId, "size" to sizeMap(size))
    }
  }

  fun unloadModel(modelId: String, promise: Promise) = onGlThread(promise) {
    if (models.remove(modelId) == null) {
      throw ArException(ArErrorCode.MODEL_NOT_LOADED, "No model is loaded as that id.")
    }
    nodes.values.filter { it.modelId == modelId }.forEach { removeNodeOnGlThread(it) }
    null
  }

  fun placeModel(request: PlaceRequest, promise: Promise) = onGlThread(promise) {
    requireStarted()
    when (request.anchor.kind) {
      BODY_KIND -> throw ArException(ArErrorCode.BODY_ANCHOR_UNSUPPORTED, "ARCore has no body tracking.")
      PLANE_KIND -> Unit
      else -> throw ArException(ArErrorCode.SESSION_FAILED, "Unknown anchor kind.")
    }
    val model = models[request.modelId]
      ?: throw ArException(ArErrorCode.MODEL_NOT_LOADED, "No model is loaded as that id.")
    val point = request.anchor.screenPoint
      ?: throw ArException(ArErrorCode.NO_SURFACE_FOUND, "A plane placement needs a screenPoint.")
    val anchor = hitTestPlane(point.x, point.y)
      ?: throw ArException(ArErrorCode.NO_SURFACE_FOUND, "No surface was found at that point.")
    nodeMap(
      addNode(request.modelId, model, anchor, request.uniformScale ?: 1f, request.yawDegrees ?: 0f),
    )
  }

  fun updateNode(nodeId: String, update: NodeUpdate, promise: Promise) = onGlThread(promise) {
    val node = nodes[nodeId] ?: throw ArException(ArErrorCode.NODE_NOT_FOUND, "No node has that id.")
    update.uniformScale?.let { node.uniformScale = requireValidScale(it) }
    update.yawDegrees?.let { node.yawDegrees = it }
    update.isVisible?.let { node.isVisible = it }
    nodeMap(node)
  }

  fun removeNode(nodeId: String, promise: Promise) = onGlThread(promise) {
    val node = nodes[nodeId] ?: throw ArException(ArErrorCode.NODE_NOT_FOUND, "No node has that id.")
    removeNodeOnGlThread(node)
    null
  }

  // ---- Android lifecycle ----

  fun onActivityBackground() {
    surface?.runOnGlThread {
      if (state == ArSessionState.RUNNING) {
        isPausedByLifecycle = true
        runCatching { pauseOnGlThread() }
      }
    }
  }

  fun onActivityForeground() {
    surface?.runOnGlThread {
      if (isPausedByLifecycle) {
        isPausedByLifecycle = false
        runCatching { resumeOnGlThread() }.onFailure { failSession(toArException(it)) }
      }
    }
  }

  // ---- Per frame, on the GL thread ----

  fun onDrawFrame() {
    val current = session
    if (current == null || state != ArSessionState.RUNNING || !isCameraTextureBound || viewWidth == 0) {
      GLES20.glClearColor(0f, 0f, 0f, 1f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
      return
    }
    val target = surface ?: return
    try {
      if (isGeometryDirty) {
        current.setDisplayGeometry(target.displayRotation, viewWidth, viewHeight)
        modelRenderer?.resize(viewWidth, viewHeight)
        isGeometryDirty = false
      }
      val frame = current.update()
      lastFrame = frame
      cameraBackground.draw(frame)
      publishTracking(frame)
      publishPlanes(current)
      drawModels(frame)
      frameStats?.onFrame(System.nanoTime())?.let { emit("frameStats", it) }
    } catch (error: Throwable) {
      failSession(toArException(error))
    }
  }

  // ---- Internals ----

  private fun bindCameraTexture() {
    val current = session ?: return
    if (cameraBackground.textureId == 0) return
    current.setCameraTextureName(cameraBackground.textureId)
    isCameraTextureBound = true
  }

  private fun beginStart(): Boolean {
    synchronized(stateLock) {
      if (state != ArSessionState.IDLE) return false
      state = ArSessionState.STARTING
    }
    emitState(ArSessionState.STARTING, null)
    return true
  }

  private fun failStart(promise: Promise, error: ArException) {
    synchronized(stateLock) { state = ArSessionState.IDLE }
    emitState(ArSessionState.IDLE, null)
    promise.reject(error)
  }

  private fun startOnGlThread(intervalMs: Long?, promise: Promise) {
    val target = surface
    if (target == null) {
      failStart(promise, ArException(ArErrorCode.VIEW_NOT_MOUNTED, "The AR view was removed while starting."))
      return
    }
    target.runOnGlThread {
      try {
        val activity = appContext.currentActivity
          ?: throw ArException(ArErrorCode.SESSION_FAILED, "There is no foreground activity.")
        val created = Session(activity)
        session = created
        created.configure(
          Config(created).apply {
            planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
            updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
            lightEstimationMode = Config.LightEstimationMode.DISABLED
            focusMode = Config.FocusMode.AUTO
          },
        )
        modelRenderer = ModelRenderer().also { it.setSurface(overlaySurface, overlayFlags) }
        bindCameraTexture()
        isGeometryDirty = true
        // A session stopped while paused leaves the draw loop paused; onResume does nothing if it is running.
        target.resumeRendering()
        created.resume()
        frameStats = intervalMs?.let { FrameStatsTracker(it, target.refreshRateHz) }
        lastTracking = null
        lastPlaneCount = -1
        synchronized(stateLock) { state = ArSessionState.RUNNING }
        emitState(ArSessionState.RUNNING, null)
        promise.resolve()
      } catch (error: Throwable) {
        releaseSessionResources()
        failStart(promise, toArException(error))
      }
    }
  }

  private fun pauseOnGlThread() {
    when (state) {
      ArSessionState.RUNNING -> {
        session?.pause()
        surface?.pauseRendering()
        setState(ArSessionState.PAUSED)
      }
      ArSessionState.PAUSED -> Unit
      else -> throw notStarted()
    }
  }

  private fun resumeOnGlThread() {
    when (state) {
      ArSessionState.PAUSED -> {
        isPausedByLifecycle = false
        surface?.resumeRendering()
        session?.resume()
        setState(ArSessionState.RUNNING)
      }
      ArSessionState.RUNNING -> Unit
      else -> throw notStarted()
    }
  }

  /** Releases the camera and drops every model and node; leaves the controller idle. */
  private fun teardown() {
    releaseSessionResources()
    isPausedByLifecycle = false
    val previous = state
    synchronized(stateLock) { state = ArSessionState.IDLE }
    if (previous != ArSessionState.IDLE) emitState(ArSessionState.IDLE, null)
  }

  private fun releaseSessionResources() {
    nodes.values.forEach { node ->
      node.anchor.detach()
      modelRenderer?.removeModel(node.model)
    }
    nodes.clear()
    models.clear()
    modelRenderer?.destroy()
    modelRenderer = null
    session?.close()
    session = null
    lastFrame = null
    frameStats = null
    isCameraTextureBound = false
  }

  /** The session stopped on its own: release the camera, keep the models and report it. */
  private fun failSession(error: ArException) {
    runCatching { session?.pause() }
    synchronized(stateLock) { state = ArSessionState.FAILED }
    emitState(ArSessionState.FAILED, error.errorCode)
  }

  private fun setState(next: ArSessionState) {
    synchronized(stateLock) { state = next }
    emitState(next, null)
  }

  private fun emitState(next: ArSessionState, errorCode: ArErrorCode?) {
    emit("sessionStateChanged", mapOf("state" to next.name, "errorCode" to errorCode?.name))
  }

  private fun requireStarted() {
    if (state != ArSessionState.RUNNING && state != ArSessionState.PAUSED) throw notStarted()
  }

  private fun requireRenderer(): ModelRenderer =
    modelRenderer ?: throw notStarted()

  private fun notStarted() = ArException(ArErrorCode.SESSION_NOT_STARTED, "Start a session first.")

  private fun requireValidScale(scale: Float): Float {
    if (!scale.isFinite() || scale <= 0f) {
      throw ArException(ArErrorCode.SESSION_FAILED, "uniformScale must be greater than 0.")
    }
    return scale
  }

  private fun readModelFile(uri: String): ByteBuffer {
    val parsed = Uri.parse(uri)
    val path = parsed.path
    if (parsed.scheme != "file" || path == null) {
      throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The model uri must be a local file:// uri.")
    }
    val file = File(path)
    if (!file.isFile || file.length() > MAX_MODEL_BYTES) {
      throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The model file is missing or too large.")
    }
    return try {
      val buffer = ByteBuffer.allocateDirect(file.length().toInt())
      file.inputStream().use { input ->
        val chunk = ByteArray(64 * 1024)
        while (true) {
          val read = input.read(chunk)
          if (read < 0) break
          buffer.put(chunk, 0, read)
        }
      }
      buffer.flip()
      buffer
    } catch (error: java.io.IOException) {
      throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The model file could not be read.", error)
    }
  }

  /** The nearest horizontal surface under a screen point, as an anchor; null if there is none. */
  private fun hitTestPlane(fractionX: Float, fractionY: Float): NodeAnchor? {
    val frame = lastFrame ?: return null
    if (frame.camera.trackingState != TrackingState.TRACKING) return null
    val hit = frame.hitTest(fractionX * viewWidth, fractionY * viewHeight).firstOrNull {
      val trackable = it.trackable
      trackable is Plane && trackable.isPoseInPolygon(it.hitPose)
    } ?: return null
    return ArCoreNodeAnchor(hit.createAnchor())
  }

  /** Puts a copy of [model] in the scene at [anchor]; the one path every placement goes through. */
  internal fun addNode(
    modelId: String,
    model: LoadedModel,
    anchor: NodeAnchor,
    scale: Float,
    yawDegrees: Float,
  ): PlacedNode {
    val renderer = requireRenderer()
    val sceneAsset = try {
      renderer.addModel(model.glb.duplicate())
    } catch (error: Throwable) {
      anchor.detach()
      throw error
    }
    val node = PlacedNode(
      nodeId = UUID.randomUUID().toString(),
      modelId = modelId,
      anchor = anchor,
      model = sceneAsset,
      uniformScale = requireValidScale(scale),
      yawDegrees = yawDegrees,
      isVisible = true,
    )
    nodes[node.nodeId] = node
    return node
  }

  private fun removeNodeOnGlThread(node: PlacedNode) {
    nodes.remove(node.nodeId)
    node.anchor.detach()
    modelRenderer?.removeModel(node.model)
  }

  private fun publishTracking(frame: Frame) {
    val tracking = mapTracking(frame.camera)
    if (tracking == lastTracking) return
    lastTracking = tracking
    emit("trackingChanged", mapOf("state" to tracking.first.name, "reason" to tracking.second.name))
  }

  private fun publishPlanes(current: Session) {
    val count = current.getAllTrackables(Plane::class.java)
      .count { it.trackingState == TrackingState.TRACKING && it.subsumedBy == null }
    if (count == lastPlaneCount) return
    lastPlaneCount = count
    emit("planesChanged", mapOf("planeCount" to count))
  }

  private fun drawModels(frame: Frame) {
    val renderer = modelRenderer ?: return
    val camera = frame.camera
    camera.displayOrientedPose.toMatrix(cameraMatrix, 0)
    camera.getProjectionMatrix(projectionMatrix, 0, NEAR_METRES, FAR_METRES)
    renderer.updateCamera(cameraMatrix, projectionMatrix)
    for (node in nodes.values) {
      val isShown = node.isVisible && node.anchor.isTracking
      renderer.setVisible(node.model, isShown)
      if (!isShown) continue
      node.worldPose().toMatrix(poseMatrix, 0)
      Matrix.scaleM(poseMatrix, 0, node.uniformScale, node.uniformScale, node.uniformScale)
      Matrix.translateM(poseMatrix, 0, 0f, node.model.groundOffsetY, 0f)
      renderer.setTransform(node.model, poseMatrix)
    }
    renderer.render(System.nanoTime())
  }

  /** Runs [block] on the GL thread and settles [promise] with what it returns or throws. */
  private fun onGlThread(promise: Promise, block: () -> Any?) {
    val target = surface
    if (target == null) {
      promise.reject(ArException(ArErrorCode.SESSION_NOT_STARTED, "Start a session first."))
      return
    }
    target.runOnGlThread {
      try {
        promise.resolve(block())
      } catch (error: Throwable) {
        promise.reject(toArException(error))
      }
    }
  }

  private fun sizeMap(size: ModelSize) =
    mapOf("x" to size.x.toDouble(), "y" to size.y.toDouble(), "z" to size.z.toDouble())

  private fun nodeMap(placed: PlacedNode): Map<String, Any?> {
    val pose = placed.worldPose()
    val t = pose.translation
    val q = pose.rotationQuaternion
    return mapOf(
      "nodeId" to placed.nodeId,
      "modelId" to placed.modelId,
      "anchorKind" to PLANE_KIND,
      "pose" to mapOf(
        "position" to mapOf("x" to t[0].toDouble(), "y" to t[1].toDouble(), "z" to t[2].toDouble()),
        "rotation" to mapOf("x" to q[0].toDouble(), "y" to q[1].toDouble(), "z" to q[2].toDouble(), "w" to q[3].toDouble()),
      ),
      "uniformScale" to placed.uniformScale.toDouble(),
    )
  }
}
