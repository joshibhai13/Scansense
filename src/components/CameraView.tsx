import { CameraView as ExpoCameraView } from 'expo-camera';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';

import {
  getScanSenseLiveCameraView,
  isScanSenseVisionAvailable,
  NativeDocumentDetectionEvent,
  ScanSenseLiveCameraViewRef,
} from '../../modules/scansense-vision';

export interface CapturedPhotoResult {
  uri: string;
  width: number;
  height: number;
}

export interface ScanSenseCameraRef {
  capturePhoto: () => Promise<CapturedPhotoResult>;
}

interface ScanSenseCameraProps {
  facing: 'front' | 'back';
  enableTorch: boolean;
  active: boolean;
  detectDocuments?: boolean;
  preferNativeVision?: boolean;
  onCameraReady?: () => void;
  onMountError?: (message: string) => void;
  onDocumentDetected?: (event: NativeDocumentDetectionEvent) => void;
}

export const ScanSenseCamera = forwardRef<
  ScanSenseCameraRef,
  ScanSenseCameraProps
>(function ScanSenseCamera(
  {
    facing,
    enableTorch,
    active,
    detectDocuments = false,
    preferNativeVision = false,
    onCameraReady,
    onMountError,
    onDocumentDetected,
  },
  ref
) {
  const expoCameraRef = useRef<ExpoCameraView | null>(null);
  const nativeCameraRef = useRef<ScanSenseLiveCameraViewRef | null>(null);
  const isReadyRef = useRef(false);
  const [isAppForeground, setIsAppForeground] = useState(
    AppState.currentState === 'active'
  );
  const captureLockRef = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setIsAppForeground(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  const effectiveActive = active && isAppForeground;
  const useNativeVisionCamera =
    preferNativeVision && isScanSenseVisionAvailable();
  const NativeVisionView = useNativeVisionCamera
    ? getScanSenseLiveCameraView()
    : null;

  useEffect(() => {
    if (!NativeVisionView && Platform.OS === 'android' && !effectiveActive) {
      isReadyRef.current = false;
    }
  }, [NativeVisionView, effectiveActive]);

  const handleReady = useCallback(() => {
    isReadyRef.current = true;
    onCameraReady?.();
  }, [onCameraReady]);

  const handleMountError = useCallback(
    (message: string) => {
      isReadyRef.current = false;
      onMountError?.(message);
    },
    [onMountError]
  );

  useImperativeHandle(
    ref,
    () => ({
      capturePhoto: async () => {
        if (captureLockRef.current) {
          throw new Error('A capture is already in progress.');
        }
        if (!effectiveActive) {
          throw new Error('Camera is currently paused.');
        }
        if (!isReadyRef.current) {
          throw new Error('Camera is still initializing. Please wait a moment.');
        }

        captureLockRef.current = true;
        try {
          if (NativeVisionView && nativeCameraRef.current) {
            const photo = await nativeCameraRef.current.capturePhotoAsync();
            if (!photo?.uri) {
              throw new Error('Camera did not return a valid image.');
            }
            return {
              uri: photo.uri,
              width: photo.width,
              height: photo.height,
            };
          }

          if (!expoCameraRef.current) {
            throw new Error('Camera reference is unavailable.');
          }
          const photo = await expoCameraRef.current.takePictureAsync({
            quality: 0.92,
            skipProcessing: false,
            shutterSound: true,
          });
          if (!photo?.uri) {
            throw new Error('Camera did not return a valid image.');
          }
          return {
            uri: photo.uri,
            width: photo.width,
            height: photo.height,
          };
        } finally {
          captureLockRef.current = false;
        }
      },
    }),
    [NativeVisionView, effectiveActive]
  );

  if (NativeVisionView) {
    return (
      <View style={styles.container}>
        <NativeVisionView
          ref={nativeCameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          enableTorch={enableTorch && facing === 'back'}
          active={effectiveActive}
          detectDocuments={detectDocuments}
          onCameraReady={handleReady}
          onMountError={(e) =>
            handleMountError(
              e?.nativeEvent?.message ?? 'Unable to initialize camera hardware.'
            )
          }
          onDocumentDetected={(e) => {
            if (e?.nativeEvent) {
              onDocumentDetected?.(e.nativeEvent);
            }
          }}
        />
      </View>
    );
  }

  // On Android, ExpoCameraView ignores the iOS-only `active` prop; unmount while inactive
  // so CameraX cleanly releases the hardware on background/navigation and rebinds on return.
  if (Platform.OS === 'android' && !effectiveActive) {
    return <View style={styles.container} />;
  }

  return (
    <View style={styles.container}>
      <ExpoCameraView
        ref={expoCameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        enableTorch={enableTorch && facing === 'back'}
        active={Platform.OS === 'ios' ? effectiveActive : undefined}
        mode="picture"
        autofocus={Platform.OS === 'ios' ? 'on' : undefined}
        onCameraReady={handleReady}
        onMountError={(e) =>
          handleMountError(
            e?.message ?? 'Unable to initialize camera hardware.'
          )
        }
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
