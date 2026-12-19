package expo.modules.artryon

import android.view.Surface
import com.google.android.filament.Engine
import com.google.android.filament.EntityManager
import com.google.android.filament.Filament
import com.google.android.filament.IndirectLight
import com.google.android.filament.LightManager
import com.google.android.filament.Renderer
import com.google.android.filament.Scene
import com.google.android.filament.SwapChain
import com.google.android.filament.Viewport
import com.google.android.filament.gltfio.AssetLoader
import com.google.android.filament.gltfio.FilamentAsset
import com.google.android.filament.gltfio.Gltfio
import com.google.android.filament.gltfio.ResourceLoader
import com.google.android.filament.gltfio.UbershaderProvider
import java.nio.ByteBuffer
import com.google.android.filament.Camera as FilamentCamera
import com.google.android.filament.View as FilamentView

/** A model that is in the Filament scene. [groundOffsetY] lifts the model so its lowest point is at the anchor. */
internal class SceneAsset(val asset: FilamentAsset, val groundOffsetY: Float) {
  var isInScene: Boolean = true
}

/** Size of a model's bounding box in metres, before any scale. */
internal data class ModelSize(val x: Float, val y: Float, val z: Float)

/**
 * Draws the garment models with Filament onto a transparent surface above the camera feed.
 *
 * Filament's API is not thread-safe: the engine is created on the GL thread of `ArTryOnView` and every
 * call, including [destroy], happens there. The OpenGL work itself runs on Filament's own driver
 * thread with its own context, so it does not disturb the context that draws the camera.
 */
internal class ModelRenderer {
  private val entities = EntityManager.get()
  private val engine: Engine = Engine.create()
  private val renderer: Renderer = engine.createRenderer()
  private val scene: Scene = engine.createScene()
  private val view: FilamentView = engine.createView()
  private val cameraEntity: Int = entities.create()
  private val camera: FilamentCamera = engine.createCamera(cameraEntity)
  private val sun: Int = entities.create()
  private val indirectLight: IndirectLight
  private val materials = UbershaderProvider(engine)
  private val assetLoader = AssetLoader(engine, materials, entities)
  private val resourceLoader = ResourceLoader(engine)
  private val projection = DoubleArray(16)
  private var swapChain: SwapChain? = null

  init {
    // Clear to fully transparent so the camera feed shows through wherever there is no model.
    renderer.clearOptions = Renderer.ClearOptions().apply { clear = true }
    view.scene = scene
    view.camera = camera
    view.blendMode = FilamentView.BlendMode.TRANSLUCENT

    LightManager.Builder(LightManager.Type.DIRECTIONAL)
      .color(1f, 0.97f, 0.92f)
      .intensity(SUN_LUX)
      .direction(0.4f, -1f, -0.6f)
      .castShadows(false)
      .build(engine, sun)
    scene.addEntity(sun)

    // One band of spherical harmonics is a flat ambient light; ARCore light estimation is not in version 1.
    indirectLight = IndirectLight.Builder()
      .irradiance(1, floatArrayOf(1f, 1f, 1f))
      .intensity(AMBIENT_LUX)
      .build(engine)
    scene.indirectLight = indirectLight
  }

  /** Replaces the surface models are drawn on; null when the surface is gone. */
  fun setSurface(surface: Surface?, flags: Long) {
    swapChain?.let {
      engine.destroySwapChain(it)
      engine.flushAndWait()
    }
    swapChain = surface?.let { engine.createSwapChain(it, flags) }
  }

  fun resize(width: Int, height: Int) {
    view.viewport = Viewport(0, 0, width, height)
  }

  /** Both matrices are column-major, as ARCore writes them. */
  fun updateCamera(cameraToWorld: FloatArray, projectionMatrix: FloatArray) {
    camera.setModelMatrix(cameraToWorld)
    for (i in projection.indices) projection[i] = projectionMatrix[i].toDouble()
    camera.setCustomProjection(projection, NEAR_METRES.toDouble(), FAR_METRES.toDouble())
  }

  fun render(frameTimeNanos: Long) {
    val target = swapChain ?: return
    if (renderer.beginFrame(target, frameTimeNanos)) {
      renderer.render(view)
      renderer.endFrame()
    }
  }

  /** Parses [glb] only to check it and read its size; nothing is kept. Throws `MODEL_LOAD_FAILED`. */
  fun measure(glb: ByteBuffer): ModelSize {
    val asset = assetLoader.createAsset(glb)
      ?: throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The file is not a valid .glb model.")
    try {
      val half = asset.boundingBox.halfExtent
      return ModelSize(half[0] * 2, half[1] * 2, half[2] * 2)
    } finally {
      assetLoader.destroyAsset(asset)
    }
  }

  /** Creates a new copy of the model in the scene (hidden until [setTransform] and [setVisible]). */
  fun addModel(glb: ByteBuffer): SceneAsset {
    val asset = assetLoader.createAsset(glb)
      ?: throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The file is not a valid .glb model.")
    try {
      resourceLoader.loadResources(asset)
      asset.releaseSourceData()
    } catch (error: Throwable) {
      assetLoader.destroyAsset(asset)
      throw ArException(ArErrorCode.MODEL_LOAD_FAILED, "The model's resources could not be loaded.", error)
    }
    val box = asset.boundingBox
    val sceneAsset = SceneAsset(asset, groundOffsetY = -(box.center[1] - box.halfExtent[1]))
    scene.addEntities(asset.entities)
    return sceneAsset
  }

  fun removeModel(model: SceneAsset) {
    if (model.isInScene) scene.removeEntities(model.asset.entities)
    assetLoader.destroyAsset(model.asset)
  }

  fun setVisible(model: SceneAsset, isVisible: Boolean) {
    if (model.isInScene == isVisible) return
    if (isVisible) scene.addEntities(model.asset.entities) else scene.removeEntities(model.asset.entities)
    model.isInScene = isVisible
  }

  /** [worldFromModel] is column-major. */
  fun setTransform(model: SceneAsset, worldFromModel: FloatArray) {
    val transforms = engine.transformManager
    transforms.setTransform(transforms.getInstance(model.asset.root), worldFromModel)
  }

  fun destroy() {
    setSurface(null, 0)
    resourceLoader.destroy()
    materials.destroyMaterials()
    scene.removeEntity(sun)
    engine.lightManager.destroy(sun)
    entities.destroy(sun)
    engine.destroyIndirectLight(indirectLight)
    engine.destroyCameraComponent(cameraEntity)
    entities.destroy(cameraEntity)
    engine.destroyView(view)
    engine.destroyScene(scene)
    engine.destroyRenderer(renderer)
    engine.destroy()
  }

  private companion object {
    // Daylight and a soft fill, in the physical units Filament's default camera exposure expects.
    const val SUN_LUX = 90_000f
    const val AMBIENT_LUX = 25_000f

    init {
      Filament.init()
      Gltfio.init()
    }
  }
}
