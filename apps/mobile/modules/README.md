# Native Modules (Kotlin / Swift)

The actual native platform code lives in:
- `ios/SerendevaMobile/NativeModules/` — Swift implementations
- `android/.../nativemodules/` — Kotlin implementations

JS-side bridge interfaces are in `src/native/`.

**AR:** the contract the `ArTryOn` module (Kotlin for ARCore, Swift for ARKit) must meet is in `docs/AR_BRIDGE.md`; its TypeScript side is `src/native/ar/`.
