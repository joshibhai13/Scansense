import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CameraPermissionView } from '@/components/CameraPermissionView';
import {
  ScanSenseCamera,
  ScanSenseCameraRef,
} from '@/components/CameraView';
import { DocumentOutline } from '@/components/DocumentOutline';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { Radius, Spacing } from '@/constants/theme';
import { useCameraPermissions } from '@/hooks/useCameraPermissions';
import { useDocumentDetection } from '@/hooks/useDocumentDetection';
import {
  getCameraCapabilities,
  launchAppleDocumentScanner,
  pickImageFromLibrary,
} from '@/services/cameraService';
import { detectDocumentInStillImage } from '@/services/documentDetectionService';
import { setActiveScanDraft } from '@/services/scanSessionStore';
import {
  DEFAULT_APP_SETTINGS,
  getAppSettings,
} from '@/services/storageService';
import { DocumentFilterPreset } from '@/types/scan';
import { getDefaultDocumentCorners } from '@/utils/imageUtils';

export default function DocumentScannerScreen() {
  const { appendToScanId } = useLocalSearchParams<{ appendToScanId?: string }>();
  const cameraRef = useRef<ScanSenseCameraRef | null>(null);
  const capturingRef = useRef(false);

  const permissions = useCameraPermissions();
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(
    DEFAULT_APP_SETTINGS.autoCaptureEnabled
  );
  const [defaultFilter, setDefaultFilter] = useState<DocumentFilterPreset>(
    DEFAULT_APP_SETTINGS.defaultFilter
  );
  const [hapticsEnabled, setHapticsEnabled] = useState(
    DEFAULT_APP_SETTINGS.hapticsEnabled
  );
  const [isProcessingCapture, setIsProcessingCapture] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('Analyzing document...');
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  const capabilities = getCameraCapabilities();

  useEffect(() => {
    getAppSettings()
      .then((settings) => {
        setAutoCaptureEnabled(settings.autoCaptureEnabled);
        setDefaultFilter(settings.defaultFilter);
        setHapticsEnabled(settings.hapticsEnabled);
      })
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      capturingRef.current = false;
      setIsProcessingCapture(false);
      return () => {
        setIsScreenFocused(false);
        setTorchEnabled(false);
      };
    }, [])
  );

  const finalizeDocumentImage = useCallback(
    async (uri: string, width?: number, height?: number) => {
      setProcessingLabel('Detecting document boundaries...');
      setIsProcessingCapture(true);
      try {
        const detection = await detectDocumentInStillImage(uri);
        const initialCorners =
          detection.detected && detection.corners
            ? detection.corners
            : getDefaultDocumentCorners(0.08);

        setActiveScanDraft({
          mode: 'document',
          originalUri: uri,
          processedUri: uri,
          width: detection.width ?? width,
          height: detection.height ?? height,
          corners: initialCorners,
          detection,
          filter: defaultFilter,
          rotation: 0,
          targetScanId: appendToScanId,
        });

        router.push('/scanner/preview');
      } catch (error) {
        Alert.alert(
          'Document Analysis Failed',
          error instanceof Error
            ? error.message
            : 'Could not prepare the captured document.'
        );
      } finally {
        capturingRef.current = false;
        setIsProcessingCapture(false);
      }
    },
    [appendToScanId, defaultFilter]
  );

  const handleCapture = useCallback(async () => {
    if (capturingRef.current || isProcessingCapture || !cameraReady) return;
    if (!cameraRef.current) return;

    capturingRef.current = true;
    setProcessingLabel('Capturing photo...');
    setIsProcessingCapture(true);

    try {
      if (hapticsEnabled) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
      const photo = await cameraRef.current.capturePhoto();
      await finalizeDocumentImage(photo.uri, photo.width, photo.height);
    } catch (error) {
      capturingRef.current = false;
      setIsProcessingCapture(false);
      Alert.alert(
        'Capture Failed',
        error instanceof Error ? error.message : 'Unable to capture photo.'
      );
    }
  }, [cameraReady, finalizeDocumentImage, hapticsEnabled, isProcessingCapture]);

  const {
    liveSupported,
    detection,
    stability,
    handleNativeDetection,
    reset: resetDetection,
  } = useDocumentDetection({
    enabled:
      permissions.granted &&
      isScreenFocused &&
      cameraReady &&
      !isProcessingCapture &&
      !mountError,
    autoCaptureEnabled,
    isCapturing: isProcessingCapture,
    onAutoCapture: handleCapture,
  });

  const handleImportFromGallery = async () => {
    if (capturingRef.current || isProcessingCapture) return;
    const picked = await pickImageFromLibrary();
    if (picked.error) {
      Alert.alert('Import Unavailable', picked.error);
      return;
    }
    if (picked.canceled || !picked.uri) return;
    await finalizeDocumentImage(picked.uri, picked.width, picked.height);
  };

  const handleAppleVisionKitScan = async () => {
    const res = await launchAppleDocumentScanner();
    if (res.error) {
      Alert.alert('Scanner Unavailable', res.error);
      return;
    }
    if (res.canceled || res.pages.length === 0) return;
    const firstUri = res.pages[0];
    setActiveScanDraft({
      mode: 'document',
      originalUri: firstUri,
      processedUri: firstUri,
      corners: null,
      detection: null,
      filter: 'original',
      rotation: 0,
      targetScanId: appendToScanId,
    });
    router.push('/scanner/preview');
  };

  const handlePreviewLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPreviewSize({ width, height });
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
        onImportFromLibrary={handleImportFromGallery}
        onClose={() => router.back()}
      />
    );
  }

  const statusColor =
    stability.status === 'ready'
      ? '#30D158'
      : stability.status === 'stabilizing'
        ? '#0A84FF'
        : stability.status === 'too-close-or-clipped' ||
            stability.status === 'too-small' ||
            stability.status === 'blurry'
          ? '#FF9F0A'
          : '#E5E7EB';

  return (
    <View style={styles.blackFill}>
      <View style={styles.cameraStage} onLayout={handlePreviewLayout}>
        <ScanSenseCamera
          ref={cameraRef}
          facing="back"
          enableTorch={torchEnabled}
          active={isScreenFocused && permissions.granted}
          detectDocuments={liveSupported}
          preferNativeVision
          onCameraReady={() => {
            setMountError(null);
            setCameraReady(true);
          }}
          onMountError={(msg) => {
            setCameraReady(false);
            setMountError(msg);
          }}
          onDocumentDetected={handleNativeDetection}
        />

        {liveSupported && detection.detected ? (
          <DocumentOutline
            width={previewSize.width}
            height={previewSize.height}
            corners={detection.corners}
            status={stability.status}
          />
        ) : null}

        {mountError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="warning-outline" size={20} color="#FF9F0A" />
            <Text style={styles.errorText}>{mountError}</Text>
            <Pressable
              onPress={handleImportFromGallery}
              style={styles.errorAction}
            >
              <Text style={styles.errorActionText}>Import Photo</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Top Controls Overlay */}
      <SafeAreaView pointerEvents="box-none" style={styles.overlayRoot}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityLabel="Cancel Scanning"
            style={styles.topPillButton}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>

          <View style={styles.topRightGroup}>
            <Pressable
              onPress={() => setTorchEnabled((v) => !v)}
              accessibilityLabel="Toggle Flashlight"
              style={[
                styles.topPillButton,
                torchEnabled && styles.topPillActive,
              ]}
            >
              <Ionicons
                name={torchEnabled ? 'flash' : 'flash-off-outline'}
                size={20}
                color={torchEnabled ? '#000000' : '#FFFFFF'}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                resetDetection();
                setAutoCaptureEnabled((v) => !v);
              }}
              style={[
                styles.autoToggle,
                autoCaptureEnabled && liveSupported && styles.autoToggleActive,
              ]}
            >
              <Ionicons
                name={autoCaptureEnabled ? 'sparkles' : 'hand-left-outline'}
                size={15}
                color="#FFFFFF"
              />
              <Text style={styles.autoToggleText}>
                {liveSupported
                  ? autoCaptureEnabled
                    ? 'Auto'
                    : 'Manual'
                  : 'Manual'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Live Detection Status Pill */}
        <View style={styles.statusContainer} pointerEvents="none">
          <View style={styles.statusPill}>
            <View
              style={[styles.statusDot, { backgroundColor: statusColor }]}
            />
            <Text style={styles.statusText}>
              {liveSupported ? stability.label : detection.statusMessage}
            </Text>
          </View>

          {liveSupported &&
          (stability.status === 'stabilizing' ||
            stability.status === 'ready') ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(stability.progress * 100)}%`,
                    backgroundColor: statusColor,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>

        {/* Bottom Capture Controls */}
        <View style={styles.bottomBar}>
          <Pressable
            onPress={handleImportFromGallery}
            style={styles.sideActionButton}
          >
            <Ionicons name="images-outline" size={22} color="#FFFFFF" />
            <Text style={styles.sideActionLabel}>Import</Text>
          </Pressable>

          <Pressable
            onPress={handleCapture}
            disabled={!cameraReady || isProcessingCapture || Boolean(mountError)}
            accessibilityLabel="Capture Document"
            style={({ pressed }) => [
              styles.shutterOuter,
              (!cameraReady || isProcessingCapture || Boolean(mountError)) &&
                styles.shutterDisabled,
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <View style={styles.shutterInner} />
          </Pressable>

          {capabilities.systemDocumentScannerAvailable ? (
            <Pressable
              onPress={handleAppleVisionKitScan}
              style={styles.sideActionButton}
            >
              <Ionicons name="scan-circle-outline" size={22} color="#FFFFFF" />
              <Text style={styles.sideActionLabel}>
                {Platform.OS === 'ios' ? 'VisionKit' : 'Auto Scan'}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.sideActionPlaceholder}>
              <Text style={styles.engineLabel}>
                {liveSupported ? 'Vision Live' : 'Manual Mode'}
              </Text>
            </View>
          )}
        </View>
      </SafeAreaView>

      <LoadingOverlay visible={isProcessingCapture} message={processingLabel} />
    </View>
  );
}

const styles = StyleSheet.create({
  blackFill: {
    flex: 1,
    backgroundColor: '#000000',
  },
  cameraStage: {
    flex: 1,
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
  autoToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.64)',
  },
  autoToggleActive: {
    backgroundColor: 'rgba(10, 132, 255, 0.85)',
  },
  autoToggleText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  statusContainer: {
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  progressTrack: {
    width: 140,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.24)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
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
  sideActionPlaceholder: {
    width: 68,
    alignItems: 'center',
  },
  engineLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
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
    lineHeight: 20,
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
