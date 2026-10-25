import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
} from '../../../design-system';
import { GarmentEditForm } from '../components/GarmentEditForm';
import { useGarment } from '../hooks/useWardrobe';
import { describeWardrobeError } from '../utils/errors';

type Props = NativeStackScreenProps<RootStackParamList, 'EditGarment'>;

/** Correct a completed item's details; the worker still owns classification while processing. */
export function EditGarmentScreen({ route, navigation }: Props): ReactElement {
  const styles = useStyles();
  const garment = useGarment(route.params.garmentId);
  const renderBody = (): ReactElement => {
    if (garment.isPending)
      return (
        <View
          accessible
          accessibilityLabel="Loading item to edit"
          style={styles.loading}
        >
          <Skeleton height={spacing.xxl * 2} radius="md" />
        </View>
      );
    if (!garment.data)
      return (
        <EmptyState
          title="Couldn’t load this item"
          message={describeWardrobeError(garment.error)}
          actionLabel="Try again"
          onAction={() => void garment.refetch()}
        />
      );
    if (garment.data.status !== 'READY')
      return (
        <EmptyState
          title="This item isn’t ready to edit"
          message="You can correct its details once photo processing has finished successfully."
          actionLabel="Back to item"
          onAction={navigation.goBack}
        />
      );
    return (
      <GarmentEditForm
        key={garment.data.id}
        saved={garment.data}
        onDone={() => {
          if (navigation.isFocused()) navigation.goBack();
        }}
      />
    );
  };
  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Edit item" onBack={navigation.goBack} />
      {renderBody()}
    </Screen>
  );
}
const useStyles = makeStyles(() =>
  StyleSheet.create({ loading: { padding: spacing.lg } }),
);
