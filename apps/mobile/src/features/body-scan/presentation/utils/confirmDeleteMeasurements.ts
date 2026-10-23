import { Alert } from 'react-native';

const MESSAGE =
  'Your saved measurements are erased. Your avatar and wardrobe stay as they are.';

/** Asks before erasing the saved measurements; `onConfirm` runs only on "Delete". */
export function confirmDeleteMeasurements(onConfirm: () => void): void {
  Alert.alert('Delete your measurements?', MESSAGE, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}
