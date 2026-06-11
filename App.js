import React from 'react';
import { Text, TextInput } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ErrorBoundary from './src/components/ErrorBoundary';
import { AppProvider } from './src/context/AppContext';
import AppNavigator from './src/navigation/AppNavigator';
import InstallPWABanner from './src/components/InstallPWABanner';

// Tetto allo scaling dei caratteri di sistema: i testi possono ingrandirsi
// (accessibilità) ma non oltre 1.4x, così i layout non si rompono e tutte le
// funzioni restano visibili. Per ingrandire oltre, l'utente usa il pinch-zoom.
Text.defaultProps = Text.defaultProps || {};
Text.defaultProps.maxFontSizeMultiplier = 1.4;
TextInput.defaultProps = TextInput.defaultProps || {};
TextInput.defaultProps.maxFontSizeMultiplier = 1.4;

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AppProvider>
          <StatusBar style="light" />
          <AppNavigator />
          <InstallPWABanner />
        </AppProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
