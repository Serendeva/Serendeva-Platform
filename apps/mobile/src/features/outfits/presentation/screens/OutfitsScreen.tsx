import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { TabParamList } from '../../../../core/navigation/TabNavigator';
import { EmptyState, Screen, ScreenHeader } from '../../../../design-system';

/**
 * Outfit suggestions need the outfit module (recommendations for the day, the weather and
 * events), which the API does not have yet. Until then the tab says so, and points to the
 * one place a look can already be put together.
 */
export function OutfitsScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<TabParamList>>();

  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Outfits" />
      <View style={{ flex: 1 }}>
        <EmptyState
          title="Outfit ideas are on the way"
          message="Soon Séréndeva will suggest outfits from your wardrobe for the day, the weather and your plans. Meanwhile, you can put a look together yourself."
          actionLabel="Build a look"
          onAction={() => navigation.navigate('TryOn')}
        />
      </View>
    </Screen>
  );
}
