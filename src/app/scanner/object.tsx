import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CameraPermissionView } from '@/components/CameraPermissionView';
import {
  ScanSenseCamera,
  ScanSenseCameraRef,
} from '@/components/CameraView';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { Radius, Spacing } from '@/constants/theme';
import { useCameraPermissions } from '@/hooks/useCameraPermissions';
import { pickImageFromLibrary } from '@/services/cameraService';
import { setActiveScanDraft } from '@/services/scanSessionStore';

export default function ObjectScannerScreen() {
  const cameraRef = useRef<ScanSenseCameraRef | null>(null);
  const capturingRef = useRef(false);

  const permissions = useCameraPermissions();
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      capturingRef.current = false;
      setIsCapturing(false);
      return () => {
        setIsScreenFocused(false);
        setTorchEnabled(false);
      };
    }, [])
  );

  const handleOpenPreview = useCallback(
    (uri: string, width?: number, height?: number) => {
      setActiveScanDraft({
        mode: 'object',
        originalUri: uri,
        processedUri: uri,
        width,
        height,
        corners: null,
        detection: null,
        filter: 'original',
        rotation: 0,
      });
      router.push('/scanner/preview');
    },
    []
  );

  const handleCapture = async () => {
    if (capturingRef.current || isCapturing || !cameraReady) return;
    if (!cameraRef.current) return;

    capturingRef.current = true;
    setIsCapturing(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const photo = await cameraRef.current.capturePhoto();
      handleOpenPreview(photo.uri, photo.width, photo.height);
    } catch (error) {
      Alert.alert(
        'Capture Failed',
        error instanceof Error ? error.message : 'Unable to capture object.'
      );
    } finally {
      capturingRef.current = false;
      setIsCapturing(false);
    }
  };

  const handleImport = async () => {
    if (capturingRef.current || isCapturing) return;
    const picked = await pickImageFromLibrary();
    if (picked.error) {
      Alert.alert('Import Unavailable', picked.error);
      return;
    }
    if (picked.canceled || !picked.uri) return;
    handleOpenPreview(picked.uri, picked.width, picked.height);
  };

  const toggleFacing = () => {
    setFacing((prev) => {
      const next = prev === 'back' ? 'front' : 'back';
      if (next === 'front') {
        setTorchEnabled(false);
      }
      return next;
    });
  };

  if (permissions.state === 'loading') {
    return (
      <View style={styles.blackFill}>
        <LoadingOverlay visible message="Checking camera permissions..." />
      </View>
    );
  }

  if (!permissions.granted) {
    return (
      <CameraPermissionView
        state={permissions.state}
        onRequestPermission={permissions.requestPermission}
        onOpenSettings={permissions.openDeviceSettings}
        onRetry={permissions.refreshAvailability}
        onImportFromLibrary={handleImport}
        onClose={() => router.back()}
      />
    );
  }

  return (
    <View style={styles.blackFill}>
      <ScanSenseCamera
        ref={cameraRef}
        facing={facing}
        enableTorch={torchEnabled}
        active={isScreenFocused && permissions.granted}
        detectDocuments={false}
        preferNativeVision={false}
        onCameraReady={() => {
          setMountError(null);
          setCameraReady(true);
        }}
        onMountError={(msg) => {
          setCameraReady(false);
          setMountError(msg);
        }}
      />

      {/* Center Object Framing Reticle */}
      <View pointerEvents="none" style={styles.reticleContainer}>
        <View style={styles.reticleBox}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>
        <Text style={styles.reticleHint}>Center object inside frame</Text>
      </View>

      {mountError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="warning-outline" size={20} color="#FF9F0A" />
          <Text style={styles.errorText}>{mountError}</Text>
          <Pressable onPress={handleImport} style={styles.errorAction}>
            <Text style={styles.errorActionText}>Import Photo</Text>
          </Pressable>
        </View>
      ) : null}

      <SafeAreaView pointerEvents="box-none" style={styles.overlayRoot}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityLabel="Cancel Object Capture"
            style={styles.topPillButton}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>

          <View style={styles.modeTag}>
            <Ionicons name="cube-outline" size={14} color="#FFFFFF" />
            <Text style={styles.modeTagText}>Object Capture</Text>
          </View>

          <View style={styles.topRightGroup}>
            <Pressable
              onPress={() => {
                if (facing === 'back') {
                  setTorchEnabled((v) => !v);
                }
              }}
              disabled={facing === 'front'}
              accessibilityLabel="Toggle Flashlight"
              style={[
                styles.topPillButton,
                torchEnabled && facing === 'back' && styles.topPillActive,
                facing === 'front' && { opacity: 0.4 },
              ]}
            >
              <Ionicons
                name={torchEnabled ? 'flash' : 'flash-off-outline'}
                size={20}
                color={torchEnabled ? '#000000' : '#FFFFFF'}
              />
            </Pressable>

            <Pressable
              onPress={toggleFacing}
              accessibilityLabel="Switch Camera"
              style={styles.topPillButton}
            >
              <Ionicons
                name="camera-reverse-outline"
                size={20}
                color="#FFFFFF"
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.bottomBar}>
          <Pressable onPress={handleImport} style={styles.sideActionButton}>
            <Ionicons name="images-outline" size={22} color="#FFFFFF" />
            <Text style={styles.sideActionLabel}>Import</Text>
          </Pressable>

          <Pressable
            onPress={handleCapture}
            disabled={!cameraReady || isCapturing || Boolean(mountError)}
            accessibilityLabel="Capture Object"
            style={({ pressed }) => [
              styles.shutterOuter,
              (!cameraReady || isCapturing || Boolean(mountError)) &&
                styles.shutterDisabled,
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <View style={styles.shutterInner} />
          </Pressable>

          <View style={styles.sidePlaceholder}>
            <Text style={styles.facingLabel}>
              {facing === 'back' ? 'Rear' : 'Front'}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <LoadingOverlay visible={isCapturing} message="Capturing object..." />
    </View>
  );
}

const CORNER_SIZE = 22;

const styles = StyleSheet.create({
  blackFill: {
    flex: 1,
    backgroundColor: '#000000',
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  topPillButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(17, 24, 39, 0.64)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topPillActive: {
    backgroundColor: '#FFD60A',
  },
  modeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.64)',
  },
  modeTagText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  reticleContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  reticleBox: {
    width: 240,
    height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: 'rgba(255,255,255,0.75)',
  },
  tl: {
    top: 0,
    left: 0,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 8,
  },
  tr: {
    top: 0,
    right: 0,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 8,
  },
  bl: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 8,
  },
  br: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 8,
  },
  reticleHint: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    fontWeight: '500',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  sideActionButton: {
    width: 68,
    alignItems: 'center',
    gap: 4,
  },
  sideActionLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  sidePlaceholder: {
    width: 68,
    alignItems: 'center',
  },
  facingLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    fontWeight: '600',
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  shutterDisabled: {
    opacity: 0.45,
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
  },
  errorBanner: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    top: '42%',
    backgroundColor: 'rgba(17, 24, 39, 0.92)',
    borderRadius: Radius.lg,
    padding: Spacing.three,
    alignItems: 'center',
    gap: Spacing.two,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
  },
  errorAction: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    backgroundColor: '#0A84FF',
  },
  errorActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
