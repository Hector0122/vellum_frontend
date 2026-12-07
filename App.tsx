import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation';
import { Toast } from './src/shared/components/Toast';
import { useSyncQueue } from './src/shared/hooks/useSyncQueue';
import { SYNC_ENABLED } from './src/shared/lib/api';

function SyncQueueProvider() {
  useSyncQueue();
  return null;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar barStyle="light-content" translucent={false} backgroundColor="#12121A" />
        {SYNC_ENABLED && <SyncQueueProvider />}
        <AppNavigator />
        <Toast />
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
