import { useCameraPermissions as useExpoCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import {
  CameraPermissionState,
  checkCameraAvailability,
  mapPermissionResponseToState,
} from '@/services/cameraService';

export function useCameraPermissions() {
  const [permission, requestExpoPermission, getExpoPermission] =
    useExpoCameraPermissions();
  const [hardwareAvailable, setHardwareAvailable] = useState<boolean>(true);
  const [availabilityChecked, setAvailabilityChecked] = useState<boolean>(false);

  const refreshAvailability = useCallback(async () => {
    const [available] = await Promise.all([
      checkCameraAvailability(),
      getExpoPermission ? getExpoPermission() : Promise.resolve(null),
    ]);
    setHardwareAvailable(available);
    setAvailabilityChecked(true);
  }, [getExpoPermission]);

  useEffect(() => {
    let active = true;
    checkCameraAvailability().then((available) => {
      if (active) {
        setHardwareAvailable(available);
        setAvailabilityChecked(true);
      }
    });

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        Promise.all([
          checkCameraAvailability(),
          getExpoPermission ? getExpoPermission() : Promise.resolve(null),
        ]).then(([available]) => {
          if (active) {
            setHardwareAvailable(available);
            setAvailabilityChecked(true);
          }
        });
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [getExpoPermission]);

  const state: CameraPermissionState =
    !permission || !availabilityChecked
      ? 'loading'
      : mapPermissionResponseToState(
          permission.granted,
          permission.status,
          permission.canAskAgain,
          hardwareAvailable
        );

  const requestPermission = useCallback(async () => {
    const res = await requestExpoPermission();
    return res.granted;
  }, [requestExpoPermission]);

  const openDeviceSettings = useCallback(async () => {
    await Linking.openSettings();
  }, []);

  return {
    state,
    granted: state === 'granted',
    canAskAgain: permission?.canAskAgain ?? true,
    hardwareAvailable,
    requestPermission,
    openDeviceSettings,
    refreshAvailability,
  };
}
