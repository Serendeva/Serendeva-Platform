export { BodyScanIntroScreen } from './presentation/screens/BodyScanIntroScreen';
export { BodyScanCameraScreen } from './presentation/screens/BodyScanCameraScreen';
export { BodyDataConsentScreen } from './presentation/screens/BodyDataConsentScreen';
export { BodyMeasurementsScreen } from './presentation/screens/BodyMeasurementsScreen';
export { BodyScanResultScreen } from './presentation/screens/BodyScanResultScreen';
export {
  useBodyDataConsent,
  useGrantBodyDataConsent,
  useWithdrawBodyDataConsent,
} from './presentation/hooks/useBodyDataConsent';
export {
  useAvatar,
  useCreateAvatar,
  useDeleteAvatar,
} from './presentation/hooks/useAvatar';
export { AvatarStage } from './presentation/components/AvatarStage';
export { describeAvatarError } from './presentation/utils/avatarErrors';
export { isGenerating, isViewable } from './domain/entities/Avatar';
export type { Avatar } from './domain/entities/Avatar';
