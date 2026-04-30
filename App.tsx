import 'react-native-gesture-handler';
import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { HomeScreen } from './src/screens/HomeScreen';
import { CameraScreen } from './src/screens/camera-screen';
import { EditorScreen } from './src/screens/EditorScreen';
import { SettingsScreen } from './src/screens/settings-screen';
import { CameraSpikeScreen } from './src/screens/camera-spike-screen';
import { RootStackParamList } from './src/types';
import { COLORS } from './src/constants/theme';
import { mark, MARKS } from './src/services/perf-marks';

// Cold-start mark (perf-budgets §5.3). Module-eval order: this fires before
// the first React render, so it is a faithful "JS bundle ready" anchor for L7.
mark(MARKS.APP_JS_START);

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  React.useEffect(() => {
    mark(MARKS.APP_FIRST_RENDER);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName="Home"
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: COLORS.background },
              animation: 'fade',
            }}
          >
            <Stack.Screen name="Home" component={HomeScreen} />
            <Stack.Screen name="Camera" component={CameraScreen} />
            <Stack.Screen name="Editor" component={EditorScreen} />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen name="CameraSpike" component={CameraSpikeScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
