package expo.modules.artryon

import android.opengl.GLES11Ext
import android.opengl.GLES20
import com.google.ar.core.Coordinates2d
import com.google.ar.core.Frame
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer

/**
 * Draws ARCore's camera image over the whole view with plain OpenGL ES 2.
 *
 * ARCore hands the camera over as an external (OES) texture that belongs to the GL context of the
 * thread that calls `Session.update()`. That is why the camera is drawn here and not by Filament:
 * Filament would need a material compiled with its `matc` tool for an external sampler, and the
 * camera would then have to cross into Filament's own context. The models are drawn by Filament on a
 * transparent surface above this one (see `ModelRenderer`).
 *
 * Every method runs on the GL thread of `ArTryOnView`.
 */
internal class CameraBackgroundRenderer {
  var textureId: Int = 0
    private set

  private var program = 0
  private var positionLocation = 0
  private var texCoordLocation = 0
  private var samplerLocation = 0

  private val quadCoords: FloatBuffer = directFloats(QUAD_COORDS)
  private val quadTexCoords: FloatBuffer = directFloats(FloatArray(QUAD_COORDS.size))

  /** Call from `onSurfaceCreated`: the context, and so the texture and program, are new each time. */
  fun createOnGlThread() {
    val textures = IntArray(1)
    GLES20.glGenTextures(1, textures, 0)
    textureId = textures[0]
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)

    program = linkProgram(VERTEX_SHADER, FRAGMENT_SHADER)
    positionLocation = GLES20.glGetAttribLocation(program, "a_Position")
    texCoordLocation = GLES20.glGetAttribLocation(program, "a_TexCoord")
    samplerLocation = GLES20.glGetUniformLocation(program, "u_Texture")
  }

  /** Draws the camera image of [frame]. A frame without an image yet (timestamp 0) draws nothing. */
  fun draw(frame: Frame) {
    if (frame.hasDisplayGeometryChanged()) {
      // The camera image has another size and orientation than the view; ARCore maps one onto the other.
      frame.transformCoordinates2d(
        Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES,
        quadCoords,
        Coordinates2d.TEXTURE_NORMALIZED,
        quadTexCoords,
      )
    }
    if (frame.timestamp == 0L) return

    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glDepthMask(false)
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId)
    GLES20.glUseProgram(program)
    GLES20.glUniform1i(samplerLocation, 0)

    quadCoords.position(0)
    quadTexCoords.position(0)
    GLES20.glVertexAttribPointer(positionLocation, 2, GLES20.GL_FLOAT, false, 0, quadCoords)
    GLES20.glVertexAttribPointer(texCoordLocation, 2, GLES20.GL_FLOAT, false, 0, quadTexCoords)
    GLES20.glEnableVertexAttribArray(positionLocation)
    GLES20.glEnableVertexAttribArray(texCoordLocation)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    GLES20.glDisableVertexAttribArray(positionLocation)
    GLES20.glDisableVertexAttribArray(texCoordLocation)

    GLES20.glDepthMask(true)
    GLES20.glEnable(GLES20.GL_DEPTH_TEST)
  }

  private fun linkProgram(vertexSource: String, fragmentSource: String): Int {
    val vertex = compile(GLES20.GL_VERTEX_SHADER, vertexSource)
    val fragment = compile(GLES20.GL_FRAGMENT_SHADER, fragmentSource)
    val linked = GLES20.glCreateProgram()
    GLES20.glAttachShader(linked, vertex)
    GLES20.glAttachShader(linked, fragment)
    GLES20.glLinkProgram(linked)
    val status = IntArray(1)
    GLES20.glGetProgramiv(linked, GLES20.GL_LINK_STATUS, status, 0)
    if (status[0] == 0) {
      val log = GLES20.glGetProgramInfoLog(linked)
      GLES20.glDeleteProgram(linked)
      throw ArException(ArErrorCode.SESSION_FAILED, "Camera shader did not link: $log")
    }
    GLES20.glDeleteShader(vertex)
    GLES20.glDeleteShader(fragment)
    return linked
  }

  private fun compile(type: Int, source: String): Int {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, source)
    GLES20.glCompileShader(shader)
    val status = IntArray(1)
    GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0)
    if (status[0] == 0) {
      val log = GLES20.glGetShaderInfoLog(shader)
      GLES20.glDeleteShader(shader)
      throw ArException(ArErrorCode.SESSION_FAILED, "Camera shader did not compile: $log")
    }
    return shader
  }

  private companion object {
    /** A strip of two triangles covering the whole screen, in normalised device coordinates. */
    val QUAD_COORDS = floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)

    const val VERTEX_SHADER = """
      attribute vec4 a_Position;
      attribute vec2 a_TexCoord;
      varying vec2 v_TexCoord;
      void main() {
        gl_Position = a_Position;
        v_TexCoord = a_TexCoord;
      }
    """

    const val FRAGMENT_SHADER = """
      #extension GL_OES_EGL_image_external : require
      precision mediump float;
      varying vec2 v_TexCoord;
      uniform samplerExternalOES u_Texture;
      void main() {
        gl_FragColor = texture2D(u_Texture, v_TexCoord);
      }
    """

    fun directFloats(values: FloatArray): FloatBuffer =
      ByteBuffer.allocateDirect(values.size * Float.SIZE_BYTES)
        .order(ByteOrder.nativeOrder())
        .asFloatBuffer()
        .apply {
          put(values)
          position(0)
        }
  }
}
