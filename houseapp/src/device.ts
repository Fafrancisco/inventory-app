import { singleFlight } from '@fafrancisco/core';
import * as LocalAuth from 'expo-local-authentication';
import { AppState } from 'react-native';
export const verifyDevice = singleFlight(async (promptMessage: string) => {
  if (
    AppState.currentState !== 'active' ||
    (await LocalAuth.getEnrolledLevelAsync()) === LocalAuth.SecurityLevel.NONE
  )
    return false;
  const result = await LocalAuth.authenticateAsync({
    promptMessage,
    biometricsSecurityLevel: 'strong',
    disableDeviceFallback: false,
    cancelLabel: 'Cancelar',
  });
  return result.success && AppState.currentState === 'active';
});
