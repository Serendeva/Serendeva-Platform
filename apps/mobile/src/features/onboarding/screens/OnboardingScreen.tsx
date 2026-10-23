import { useEffect, useState, type ReactElement } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import { Button, Screen, ScreenHeader } from '../../../design-system';
import { useAuthStore } from '../../auth';
import { AvatarStep } from '../components/AvatarStep';
import { DoneStep } from '../components/DoneStep';
import { FirstPieceStep } from '../components/FirstPieceStep';
import { StepProgress } from '../components/StepProgress';
import { StyleStep } from '../components/StyleStep';
import { WelcomeStep } from '../components/WelcomeStep';
import { markOnboardingSeen } from '../store/onboarding.store';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

const STEP_TITLES = [
  'Welcome to Séréndeva',
  'Your style',
  'Add your first piece',
  'Make your avatar',
  'You’re all set',
] as const;
const LAST_STEP = STEP_TITLES.length - 1;

/**
 * The first-run flow: five short steps, every one skippable. However it ends (finished, skipped,
 * or left by a screen that takes over the stack) the account is marked as welcomed; closing the
 * app part-way is not an ending, so it is offered again next time.
 */
export function OnboardingScreen({ navigation }: Props): ReactElement {
  const userId = useAuthStore(s => s.user?.id);
  const [step, setStep] = useState(0);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', () => {
        if (userId !== undefined) void markOnboardingSeen(userId);
      }),
    [navigation, userId],
  );

  const handleLeave = (): void => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('Main');
  };
  const handleNext = (): void => setStep(current => current + 1);
  const handleBack = (): void => setStep(current => Math.max(0, current - 1));

  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader
        title={STEP_TITLES[step] ?? ''}
        onBack={step > 0 ? handleBack : undefined}
        action={
          step < LAST_STEP ? (
            <Button
              title="Skip for now"
              variant="ghost"
              size="sm"
              onPress={handleLeave}
            />
          ) : undefined
        }
      />
      <StepProgress step={step + 1} total={STEP_TITLES.length} />
      {step === 0 ? <WelcomeStep onNext={handleNext} /> : null}
      {step === 1 ? <StyleStep onNext={handleNext} /> : null}
      {step === 2 ? (
        <FirstPieceStep
          onAdd={() => navigation.navigate('AddClothing')}
          onNext={handleNext}
        />
      ) : null}
      {step === 3 ? (
        <AvatarStep
          onStart={() => navigation.navigate('BodyScanIntro')}
          onNext={handleNext}
        />
      ) : null}
      {step === 4 ? <DoneStep onDone={handleLeave} /> : null}
    </Screen>
  );
}
