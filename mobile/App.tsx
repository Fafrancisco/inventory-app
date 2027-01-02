import React, { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { SharedApp } from './src/shared-app';
import { Local } from './src/local-app';

export default function App() {
  const [local, setLocal] = useState(false);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {local ? (
        <Local onShared={() => setLocal(false)} />
      ) : (
        <SharedApp onLocal={() => setLocal(true)} />
      )}
    </SafeAreaProvider>
  );
}
