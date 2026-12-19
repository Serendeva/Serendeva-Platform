package expo.modules.artryon

import android.content.Context
import android.opengl.GLSurfaceView
import android.view.Surface
import android.view.SurfaceView
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.android.filament.android.UiHelper
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/** Longest the UI thread waits for the GL thread while the view is torn down. */
private const val GL_WAIT_SECONDS = 2L

/**
 * Android detaches a view's children before the view itself, and a [GLSurfaceView] ends its GL thread
 * when it is detached. [onDetaching] therefore runs first, while that thread can still take work.
 */
private class TeardownGlSurfaceView(context: Context, private val onDetaching: () -> Unit) : GLSurfaceView(context) {
  override fun onDetachedFromWindow() {
    onDetaching()
    super.onDetachedFromWindow()
  }
}

/**
 * The AR view: two surfaces stacked in one frame.
 *
 * The lower [GLSurfaceView] owns the GL thread. It draws ARCore's camera image and runs the session
 * (`ArSessionController.onDrawFrame`). The upper [SurfaceView] is transparent and Filament draws the
 * models on it, so the camera feed shows through wherever there is no model.
 */
internal class ArTryOnView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext),
  GLSurfaceView.Renderer,
  ArSurface {
  /** Children are added natively, so Android, not React Native's layout, sizes them. */
  override val shouldUseAndroidLayout = true

  private val glView = TeardownGlSurfaceView(context, ::onGlViewDetaching)
  private val overlay = SurfaceView(context)
  private val uiHelper = UiHelper()

  @Volatile private var controller: ArSessionController? = null

  /** False from the moment the GL thread is told to end until the view is attached again. */
  @Volatile private var isGlThreadAlive = true

  /** The surface Filament draws on, kept here because it can appear before the controller is attached. */
  @Volatile private var overlaySurface: Surface? = null
  @Volatile private var overlayFlags = 0L

  override val widthPx: Int get() = glView.width
  override val heightPx: Int get() = glView.height
  override val displayRotation: Int get() = display?.rotation ?: Surface.ROTATION_0
  override val refreshRateHz: Float get() = display?.refreshRate ?: DEFAULT_REFRESH_RATE_HZ

  init {
    glView.setEGLContextClientVersion(2)
    glView.preserveEGLContextOnPause = false
    glView.setRenderer(this)
    glView.renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY

    // Transparent, above the camera surface, so the models are drawn over the camera feed.
    uiHelper.isOpaque = false
    uiHelper.isMediaOverlay = true
    uiHelper.renderCallback = object : UiHelper.RendererCallback {
      override fun onNativeWindowChanged(surface: Surface) {
        overlaySurface = surface
        overlayFlags = uiHelper.swapChainFlags
        pushOverlaySurface()
      }

      // The swap chain must be gone before the surface is, so the UI thread waits here.
      override fun onDetachedFromSurface() {
        overlaySurface = null
        runOnGlThreadBlocking { controller?.onOverlaySurface(null, 0) }
      }

      override fun onResized(width: Int, height: Int) = Unit
    }
    uiHelper.attachTo(overlay)

    val frame = FrameLayout(context)
    frame.addView(glView, matchParent())
    frame.addView(overlay, matchParent())
    addView(frame, matchParent())
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    isGlThreadAlive = true
    val module = appContext.registry.getModule(AR_MODULE_NAME) as? ArTryOnModule
    controller = module?.controller?.also { it.attach(this) }
    pushOverlaySurface()
  }

  /** The view is leaving the window: drop the session and models while the GL thread still runs. */
  private fun onGlViewDetaching() {
    controller?.detach(this)
    controller = null
    isGlThreadAlive = false
  }

  // ---- GLSurfaceView.Renderer (GL thread) ----

  override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
    controller?.onGlContextCreated()
  }

  override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
    controller?.onViewSizeChanged(width, height)
  }

  override fun onDrawFrame(gl: GL10?) {
    controller?.onDrawFrame()
  }

  // ---- ArSurface ----

  override fun runOnGlThread(block: () -> Unit) {
    if (isGlThreadAlive) glView.queueEvent(block)
  }

  override fun runOnGlThreadBlocking(block: () -> Unit) {
    if (!isGlThreadAlive) return
    val done = CountDownLatch(1)
    glView.queueEvent {
      try {
        block()
      } finally {
        done.countDown()
      }
    }
    done.await(GL_WAIT_SECONDS, TimeUnit.SECONDS)
  }

  // GLSurfaceView.onPause and onResume wait for the GL thread, so they cannot run on it (the
  // controller calls these from there). They run on the UI thread, which is where Android expects them.
  override fun pauseRendering() {
    post { glView.onPause() }
  }

  override fun resumeRendering() {
    post { glView.onResume() }
  }

  private fun pushOverlaySurface() {
    val surface = overlaySurface ?: return
    val flags = overlayFlags
    runOnGlThread { controller?.onOverlaySurface(surface, flags) }
  }

  private fun matchParent() =
    ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)

  private companion object {
    const val DEFAULT_REFRESH_RATE_HZ = 60f
  }
}
