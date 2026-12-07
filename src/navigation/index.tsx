import React, { useEffect, useRef } from 'react';
import { StatusBar, Linking } from 'react-native';
import { NavigationContainer, type NavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { SignInScreen } from '@/features/auth/screens/SignInScreen';
import { SignUpScreen } from '@/features/auth/screens/SignUpScreen';
import { ForgotPasswordScreen } from '@/features/auth/screens/ForgotPasswordScreen';
import { LibraryScreen } from '@/features/library/screens/LibraryScreen';
import { HighlightsScreen } from '@/features/library/screens/HighlightsScreen';
import { ReaderScreen } from '@/features/reader/screens/ReaderScreen';
import { WidgetConfigScreen } from '@/features/widget/screens/WidgetConfigScreen';
import { DiscoverScreen } from '@/features/discover/screens/DiscoverScreen';
import { WishlistScreen } from '@/features/discover/screens/WishlistScreen';
import { ProfileScreen } from '@/features/profile/screens/ProfileScreen';
import { colors } from '@/shared/theme/colors';
import { SYNC_ENABLED } from '@/shared/lib/api';
import { importDocument } from '@/shared/lib/importDocument';
import { showToast } from '@/shared/components/Toast';
import type { RootStackParamList, AuthStackParamList } from '@/types';

const linking = {
  prefixes: ['vellum://'],
  config: {
    screens: {
      Reader: 'reader/:bookId',
    },
  },
};

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();

function AuthNavigator() {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <AuthStack.Screen name="SignIn" component={SignInScreen} />
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
      <AuthStack.Screen
        name="ForgotPassword"
        component={ForgotPasswordScreen}
      />
    </AuthStack.Navigator>
  );
}

export function AppNavigator() {
  const auth = useAuth();
  // Local mode needs no account: the library lives on the device.
  const isAuthenticated = !SYNC_ENABLED || auth.isAuthenticated;
  const loading = SYNC_ENABLED && auth.loading;
  const { loadSession } = auth;
  const navigationRef = useRef<NavigationContainerRef<RootStackParamList>>(null);

  useEffect(() => {
    if (SYNC_ENABLED) loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const handleUrl = async (url: string | null) => {
      if (!url) return;
      if (url.startsWith('vellum://reader/')) {
        const bookId = url.replace('vellum://reader/', '');
        navigationRef.current?.navigate('Reader', { bookId });
      } else if (url.startsWith('content://') || url.startsWith('file://')) {
        // "Open with" / "Share to" Vellum (see MainActivity + manifest).
        try {
          const { book } = await importDocument(url, url.split('/').pop());
          navigationRef.current?.navigate('Reader', { bookId: book.id });
        } catch (err: any) {
          showToast('error', 'Could not open file', err.message);
        }
      }
    };

    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    Linking.getInitialURL().then(handleUrl);

    return () => sub.remove();
  }, [isAuthenticated]);

  if (loading) {
    return null;
  }

  return (
    <NavigationContainer ref={navigationRef} linking={linking}>
      <StatusBar barStyle="dark-content" />
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            <RootStack.Screen name="Main" component={LibraryScreen} />
            <RootStack.Screen name="Highlights" component={HighlightsScreen} />
            <RootStack.Screen name="WidgetConfig" component={WidgetConfigScreen} />
            <RootStack.Screen name="Profile" component={ProfileScreen} />
            <RootStack.Screen name="Discover" component={DiscoverScreen} />
            <RootStack.Screen name="Wishlist" component={WishlistScreen} />
            <RootStack.Screen
              name="Reader"
              component={ReaderScreen}
              options={{ animation: 'slide_from_bottom' }}
            />
          </>
        ) : (
          <RootStack.Screen name="Auth" component={AuthNavigator} />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}
