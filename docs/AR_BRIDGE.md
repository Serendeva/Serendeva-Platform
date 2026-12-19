# AR bridge contract (BL-079, version 1)

The TypeScript interface between the AR screen (BL-081) and the native AR modules: Android with ARCore (BL-078) and, later, iOS with ARKit (BL-080). It lives in `apps/mobile/src/native/ar/`. The screen and the native code are written against it separately, which is why it is frozen first.

**Status:** published for review by Malan (screen) and whoever builds the Android module. Nothing native exists yet; this PR adds types, a safe stand-in and the code that chooses between them.

## 1. The freeze rule

- `AR_BRIDGE_VERSION` is `1`. Every native module exposes the same number as `bridgeVersion`; `getArBridge()` refuses a module with another number and answers `VERSION_MISMATCH`, so a mismatched JS and native pair fails safe instead of crashing.
- A change that only **adds** (an optional field, a new event, a new error code the screen can ignore) keeps the version. Anything else (renaming, removing, changing a type or what a call means) bumps it, and the JS types, both native modules and this file change in the **same PR**.
- `apps/mobile/__tests__/unit/native/ar-bridge.test.ts` pins the version, the module name and every fixed list, so an accidental change fails a test and has to be made on purpose.

## 2. Conventions

- Units are **metres**. The world is **right-handed with +Y up**, which is also glTF 2.0's convention, so a garment's `.glb` needs no conversion. Rotations are quaternions (x, y, z, w). Each module converts from its platform's frame to this one.
- A **screen point** is a fraction of the AR view (0 to 1, origin top-left), not pixels, so the screen does not need the view's size or the device's density.
- A model is a **local `file://` `.glb`**. The screen downloads and caches it first (as `AvatarModelCache` does for avatars); the module never receives a signed URL, in line with "keys in the database, signed URLs only in responses".
- Every call returns a promise and rejects with `ArBridgeError`, whose `code` is one of the fixed `AR_ERROR_CODES`. The `message` is for developers; the screen shows its own copy per code.

## 3. A normal run

```
getAvailability()            not supported  -> show the 3D viewer instead (section 5)
mount <bridge.View />        the camera feed and models draw into it
startSession(options)        asks for the camera if needed; resolves once the camera runs
subscribe('trackingChanged')  show "move your phone slowly" until TRACKING
loadModel({ modelId, uri })  resolves with the model's size in metres
placeModel({ modelId, anchor })   a tap on a surface (PLANE), or a body region (BODY)
updateNode(nodeId, ...)      scale, turn, hide; removeNode(nodeId) to take it off
pauseSession() / resumeSession()   the app goes to the background and returns
stopSession()                releases the camera and drops every model and node
```

`stopSession` is safe to call in any state and is what the screen calls on unmount.

## 4. The calls

| Call | Does | Rejects with |
|---|---|---|
| `getAvailability()` | Says whether AR works here and what it can do. **Never rejects**: unsupported is an answer. | n/a |
| `startSession({ frameStatsIntervalMs? })` | Starts the camera and tracking in the mounted view. | `VIEW_NOT_MOUNTED`, `SESSION_ALREADY_STARTED`, `CAMERA_PERMISSION_DENIED`, `CAMERA_UNAVAILABLE`, `UNSUPPORTED`, `SESSION_FAILED` |
| `pauseSession()` / `resumeSession()` | Releases and re-takes the camera; models and nodes stay. | `SESSION_NOT_STARTED` |
| `stopSession()` | Releases the camera; drops all models and nodes. | none in practice |
| `loadModel({ modelId, uri })` | Reads a `.glb` and returns `{ modelId, size }`. | `SESSION_NOT_STARTED`, `MODEL_LOAD_FAILED`, `MODEL_LIMIT_REACHED` |
| `unloadModel(modelId)` | Frees it; removes its nodes. | `MODEL_NOT_LOADED` |
| `placeModel({ modelId, anchor, uniformScale?, yawDegrees? })` | Puts a loaded model in the world and returns the `ArNode`. | `MODEL_NOT_LOADED`, `NO_SURFACE_FOUND`, `BODY_ANCHOR_UNSUPPORTED` |
| `updateNode(nodeId, { uniformScale?, yawDegrees?, isVisible? })` | Changes a placed node; returns it. | `NODE_NOT_FOUND` |
| `removeNode(nodeId)` | Removes one node. | `NODE_NOT_FOUND` |
| `subscribe(event, listener)` | Returns an unsubscribe function (safe to call twice). | n/a |

Events: `sessionStateChanged` (`IDLE`, `STARTING`, `RUNNING`, `PAUSED`, `FAILED`, with the error code on `FAILED`), `trackingChanged` (state plus a reason such as `EXCESSIVE_MOTION`), `planesChanged` (count of tracked surfaces) and `frameStats` (frames per second, dropped frames, window length).

`frameStats` exists because BL-078 is only done when "a GLB shows on a real Android device; frame rate recorded". The module reports it every `frameStatsIntervalMs` (at least 250) when asked, and says nothing otherwise.

## 5. What the screen must do about capabilities

`getAvailability()` returns either `{ isSupported: false, reason }` or `{ isSupported: true, capabilities }`.

- **Unsupported.** Reasons: `MODULE_MISSING` (Expo Go, a build without the module, and iOS until BL-080), `VERSION_MISMATCH`, `DEVICE_UNSUPPORTED`, `SERVICES_NOT_INSTALLED`, `SERVICES_UPDATE_REQUIRED`. The screen falls back to the existing 3D viewer (`ModelScene`) and says why in plain words. **The mobile app must keep running in Expo Go** (`CLAUDE.md`), so `MODULE_MISSING` is the normal case in development, not an error.
- **Body anchoring is not assumed.** `canAnchorToBody` may be false. ARCore's fundamentals page lists plane detection, depth, light estimation, hit testing, anchors, Augmented Images and Cloud Anchors, and no body tracking (read 2026-12-06). So on Android, a `BODY` anchor needs another source (for example a pose model) or is simply unavailable. The screen offers body placement only when the flag is true and otherwise offers plane placement. A `BODY` request on a device without it rejects with `BODY_ANCHOR_UNSUPPORTED`.
- `maxLoadedModels` is how many garments can be loaded together; a screen that shows a whole outfit loads at most that many.

## 6. What a native module must do

1. Register as `ArTryOn` (`Name("ArTryOn")`), with a view of the same name (`View(...)`), using the Expo Modules API as `AGENTS/MOBILE_ARCHITECTURE.md` §9.4 describes.
2. Expose `bridgeVersion` equal to `1`, and every call in section 4 with the same names and argument shapes.
3. Reject with an error whose `code` is one of `AR_ERROR_CODES` (an Expo `CodedError`). Any other error reaches the screen as `SESSION_FAILED`.
4. Ask for the camera permission itself in `startSession` and reject with `CAMERA_PERMISSION_DENIED` if it is refused. (The app has no camera library for this today; keeping it native avoids adding one.)
5. Emit the four events above with `sendEvent`, and do no model or session work on the JS thread.
6. Convert to the conventions in section 2 and map its platform's tracking reasons onto `ArTrackingReason`.
7. Keep the garment files private: read only the `file://` URI it is given, and log no paths or keys.

## 7. Not in version 1

Occlusion by the person's body, light matching, recording or screenshots, several people at once, saving a placement between sessions, and the iOS module itself (BL-080, deferred with the Apple account). Each can be added later without a version bump if it is optional.

## 8. Verified and not verified

**Verified (2026-12-06):** `pnpm --filter @serendeva/mobile` unit tests for the contract (12 pass), and each of three deliberate breaks of the code (version check, error-code check, unsubscribe) made exactly one test fail. `getArBridge()` answers `MODULE_MISSING` in the Jest environment, which has no native module. `expo` exports `requireOptionalNativeModule` and `requireNativeView` (read from the installed package).

**Not verified:**
- Anything on a device or in Expo Go: that `requireOptionalNativeModule` returns `null` in Expo Go (documented behaviour, not run), and that `requireNativeView` works with a real module. BL-078 is where this meets hardware.
- That the Android module can meet the contract at 60 FPS, or anchor to a body at all. The ARCore claim above is from two documentation pages, not from trying it.
- ARCore's own enum values (availability and tracking states): the pages read did not list them, so the contract uses its own names and leaves the mapping to BL-078.

## 9. Questions for the review

- **Malan:** is a `file://` GLB plus `modelId` enough for the screen, or should the module also take a remote URL and cache it? Do you want `planesChanged`, or only `trackingChanged`? Should the camera permission stay inside the module (section 6.4)?
- **Android builder:** is body anchoring realistic in the time left, or should `canAnchorToBody` be false in the demo and the demo be plane-only?
