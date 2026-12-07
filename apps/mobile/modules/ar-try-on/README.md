# ArTryOn (Android: ARCore + Filament)

The Android half of the AR bridge (BL-078). It meets the contract in [`docs/AR_BRIDGE.md`](../../../../docs/AR_BRIDGE.md): the same call names, error codes and events as `src/native/ar/types.ts`. `__tests__/unit/native/ar-android-module.test.ts` reads the Kotlin and fails when the two drift, because CI does not compile Kotlin. iOS (ARKit) is BL-080.

Expo Go does not include this module, so there `getArBridge()` answers `MODULE_MISSING` and the app carries on. A development build includes it automatically (Expo autolinks `modules/*`).

## How it works

`ArTryOnView` stacks two surfaces:

1. a `GLSurfaceView` that owns the GL thread. It draws ARCore's camera image with plain OpenGL ES (`CameraBackgroundRenderer`) and runs the session once per frame;
2. a transparent `SurfaceView` above it, where Filament draws the garment models (`ModelRenderer`). The camera shows through wherever there is no model.

Everything ARCore and Filament touch (session, engine, models, nodes) is used on the GL thread only. JS calls arrive on a module thread and hop to it with `queueEvent`; promises settle there. Filament's engine is not thread-safe, so it is created, used and destroyed on that one thread.

| File | Holds |
|---|---|
| `ArTryOnModule.kt` | The Expo module definition: calls, events, the view, the bridge version. |
| `ArSessionController.kt` | The state machine, permission, models, nodes, hit testing, the per-frame work. |
| `ArTryOnView.kt` | The two surfaces and the hand-over to the controller. |
| `ModelRenderer.kt` | Filament engine, scene, lights and glTF loading. |
| `CameraBackgroundRenderer.kt` | The camera image. |
| `ArTypes.kt`, `ArSupport.kt` | Contract enums and records; ARCore-to-bridge mappings, frame statistics. |

## Behaviour worth knowing

- **No body tracking.** ARCore has none, so `canAnchorToBody` is false and a `BODY` placement rejects with `BODY_ANCHOR_UNSUPPORTED`. The "body-anchored overlay" of the card needs another source (a pose model) and is not part of this module.
- **Placement** hit-tests a horizontal plane under the tap, anchors there, and sets the model's lowest point on the surface. Only horizontal planes are detected.
- **Lighting** is one directional light plus a flat ambient term. ARCore light estimation is not in bridge version 1.
- **Tracking reasons**: ARCore's `PAUSED` with a cause (motion, light, features) is `LIMITED`; with no cause, `BAD_STATE` or `CAMERA_UNAVAILABLE` it is `NOT_TRACKING` with `INITIALIZING`.
- **Lifecycle**: the camera is released when the app goes to the background and re-taken when it returns, whether or not JS asked. Removing the view stops the session and drops every model and node.
- **Google Play Services for AR** is required. Without it `getAvailability()` says `SERVICES_NOT_INSTALLED` or `SERVICES_UPDATE_REQUIRED` and `startSession` rejects with `UNSUPPORTED`. The module does not open the Play Store.
- A model is a local `file://` `.glb` of at most 64 MiB. Each placement gets its own copy, so one model can be placed several times.

## Pinned versions

`android/build.gradle` pins ARCore `1.57.0` and Filament and gltfio `1.75.1`. They are native libraries, so they change on purpose, not by a range.

- Filament 1.76 and later depend on `kotlin-stdlib` 2.4.0, and 1.81 needs `compileSdk` 37. This app builds with Kotlin 2.1.20 and `compileSdk` 36.
- SceneView (`arsceneview` 4.79.0, checked 2026-12-06) was considered first. It pulls in the Compose BOM and `kotlin-stdlib` 2.4.21, which this app cannot compile against, so Filament is used directly.
- Move them together with Expo's Kotlin and SDK versions.

## Try it

Prerequisites: JDK 17, the Android SDK, and `pnpm install` at the repo root.

```sh
# Build and install the dev client (regenerates android/ from app.config.ts and the autolinked modules)
pnpm --filter @serendeva/mobile android
# Later runs: start Metro and open the installed dev client
pnpm --filter @serendeva/mobile dev
```

**On a real phone.** The phone must be on [Google's ARCore device list](https://developers.google.com/ar/devices) and have "Google Play Services for AR" installed or updated from the Play Store. Turn on USB debugging, connect it (`adb devices` must list it) and run the two commands above. If Metro is not reachable over Wi-Fi, run `adb reverse tcp:8081 tcp:8081`. No screen mounts the AR view yet (BL-081); until it exists, drive the bridge from a temporary screen: mount `getArBridge().View`, call `startSession({ frameStatsIntervalMs: 1000 })`, `loadModel`, then `placeModel` after tracking reaches `TRACKING` (move the phone slowly over a floor or table) and read the `frameStats` events.

**On the emulator.** Use an x86_64 Google Play image. Android Studio's "Virtual Scene" camera is the supported ARCore source, but the Android 15 and 17 images number it camera `10`, and `Session` creation fails there (on Android 17 ARCore's log says "unknown device 0"; on Android 15 only `FatalException` was seen). A plain emulated camera (`hw.camera.back = emulated`) opens, and the session, models and drawing work. It carries no motion data, so ARCore never reaches `TRACKING`, finds no planes, and its motion tracker aborts the process after a few seconds. Google's [Run AR apps in Android Emulator](https://developers.google.com/ar/develop/java/emulator) page links the x86 build of Google Play Services for AR to install.

## Not verified

Nothing here has run on a physical phone. On the emulator (Android 15, plain emulated camera, host GPU) these were run and passed: the camera feed and a Filament-drawn model over it, `getAvailability`, start, pause, resume, stop and restart, loading and unloading, updating and removing a node, every error code listed below, the camera permission refusal, backgrounding the app, and removing the view. The frame rate there read about 60 FPS with at most one dropped frame per second; that is a host GPU, not evidence for a phone.

Not run anywhere: plane detection, tapping a surface to place a model, `TRACKING`, and the real frame rate and look of a garment on a phone.

Error codes seen on the emulator: `SESSION_NOT_STARTED`, `SESSION_ALREADY_STARTED`, `VIEW_NOT_MOUNTED`, `CAMERA_PERMISSION_DENIED`, `MODEL_LOAD_FAILED`, `MODEL_LIMIT_REACHED`, `MODEL_NOT_LOADED`, `NODE_NOT_FOUND`, `NO_SURFACE_FOUND`, `BODY_ANCHOR_UNSUPPORTED`. Not seen: `UNSUPPORTED`, `CAMERA_UNAVAILABLE`, `SESSION_FAILED`.
