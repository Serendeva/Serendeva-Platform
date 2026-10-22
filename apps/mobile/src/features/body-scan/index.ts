export { BodyScanIntroScreen } from './presentation/screens/BodyScanIntroScreen';
export { BodyScanCameraScreen } from './presentation/screens/BodyScanCameraScreen';
export { BodyDataConsentScreen } from './presentation/screens/BodyDataConsentScreen';
export { BodyScanResultScreen } from './presentation/screens/BodyScanResultScreen';
export {
  useBodyDataConsent,
  useGrantBodyDataConsent,
  useWithdrawBodyDataConsent,
} from './presentation/hooks/useBodyDataConsent';
export { useBodyScan } from './presentation/hooks/useBodyScan';
export {
  useAvatar,
  useCreateAvatar,
  useDeleteAvatar,
} from './presentation/hooks/useAvatar';
export { AvatarViewer } from './presentation/components/AvatarViewer';
export { AvatarGenerating } from './presentation/components/AvatarStatus';
export { describeAvatarError } from './presentation/utils/avatarErrors';
export { isGenerating, isViewable } from './domain/entities/Avatar';
export type { Avatar } from './domain/entities/Avatar';
