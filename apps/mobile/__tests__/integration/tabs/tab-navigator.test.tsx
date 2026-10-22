import { Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { renderTabBar } from '../../../src/core/navigation/TabNavigator';

const Tab = createBottomTabNavigator();

function Page({ name }: { name: string }) {
  return <Text>{`page:${name}`}</Text>;
}

/** The app's tab bar over throwaway pages, so a test can listen to the events it emits. */
async function renderTabs(
  listeners: {
    tabPress?: (event: { preventDefault: () => void }) => void;
    tabLongPress?: () => void;
  } = {},
): Promise<void> {
  await render(
    <NavigationContainer>
      <Tab.Navigator
        tabBar={renderTabBar}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Wardrobe" listeners={listeners}>
          {() => <Page name="Wardrobe" />}
        </Tab.Screen>
        <Tab.Screen name="Outfits" listeners={listeners}>
          {() => <Page name="Outfits" />}
        </Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>,
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('the tab bar in the navigator', () => {
  it('opens a tab that is pressed', async () => {
    await renderTabs();
    expect(screen.getByText('page:Wardrobe')).toBeOnTheScreen();

    await fireEvent.press(tab('Outfits'));

    expect(screen.getByText('page:Outfits')).toBeOnTheScreen();
    expect(tab('Outfits')).toBeSelected();
  });

  it('tells the screen about every press, and does not navigate again on the open tab', async () => {
    const tabPress = jest.fn();
    await renderTabs({ tabPress });

    await fireEvent.press(tab('Wardrobe'));
    expect(tabPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('page:Wardrobe')).toBeOnTheScreen();
    expect(screen.queryByText('page:Outfits')).toBeNull();

    await fireEvent.press(tab('Outfits'));
    expect(tabPress).toHaveBeenCalledTimes(2);
  });

  it('stays put when a screen prevents the tab press', async () => {
    await renderTabs({ tabPress: event => event.preventDefault() });

    await fireEvent.press(tab('Outfits'));

    expect(screen.getByText('page:Wardrobe')).toBeOnTheScreen();
    expect(screen.queryByText('page:Outfits')).toBeNull();
    expect(tab('Wardrobe')).toBeSelected();
  });

  it('tells the screen about a long press without navigating', async () => {
    const tabLongPress = jest.fn();
    await renderTabs({ tabLongPress });

    await fireEvent(tab('Outfits'), 'longPress');

    expect(tabLongPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('page:Wardrobe')).toBeOnTheScreen();
  });
});
