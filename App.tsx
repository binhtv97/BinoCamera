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
import { CollageScreen } from './src/screens/collage-screen';
import { SettingsScreen } from './src/screens/settings-screen';
import { CameraSpikeScreen } from './src/screens/camera-spike-screen';
import { RootStackParamList } from './src/types';
import { COLORS } from './src/constants/theme';
import { mark, MARKS } from './src/services/perf-marks';
// Singleton stores — must wrap the Navigator so every screen sees the same
// settings + presets state (see use-settings.ts / use-presets.ts).
import { SettingsProvider } from './src/hooks/use-settings';
import { PresetsProvider } from './src/hooks/use-presets';
import { ErrorBoundary } from './src/components/ui/error-boundary';

// Per-screen error boundaries — a render-phase crash in Camera (e.g. native
// SkiaCamera throw) or Editor (e.g. SkSL compile, Skia decode failure)
// shows a Retry card instead of taking down the whole app. The user can
// always pop back to Home.
function CameraScreenSafe(): React.ReactElement {
  return (
    <ErrorBoundary scope="Camera">
      <CameraScreen />
    </ErrorBoundary>
  );
}
// EditorScreen reads route + navigation via hooks (useRoute / useNavigation),
// so we don't need to forward the navigator-provided props here.
function EditorScreenSafe(): React.ReactElement {
  return (
    <ErrorBoundary scope="Editor">
      <EditorScreen />
    </ErrorBoundary>
  );
}
function CollageScreenSafe(): React.ReactElement {
  return (
    <ErrorBoundary scope="Collage">
      <CollageScreen />
    </ErrorBoundary>
  );
}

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
        <SettingsProvider>
          <PresetsProvider>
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
                <Stack.Screen name="Camera" component={CameraScreenSafe} />
                <Stack.Screen name="Editor" component={EditorScreenSafe} />
                <Stack.Screen name="Collage" component={CollageScreenSafe} />
                <Stack.Screen
                  name="Settings"
                  component={SettingsScreen}
                  options={{ presentation: 'modal' }}
                />
                <Stack.Screen name="CameraSpike" component={CameraSpikeScreen} />
              </Stack.Navigator>
            </NavigationContainer>
          </PresetsProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
