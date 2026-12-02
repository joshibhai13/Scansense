import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CameraPermissionState } from '@/services/cameraService';

interface CameraPermissionViewProps {
  state: CameraPermissionState;
  onRequestPermission: () => void;
  onOpenSettings: () => void;
  onRetry?: () => void;
  onImportFromLibrary: () => void;
  onClose: () => void;
}

export function CameraPermissionView({
  state,
  onRequestPermission,
  onOpenSettings,
  onRetry,
  onImportFromLibrary,
  onClose,
}: CameraPermissionViewProps) {
  const theme = useTheme();

  const settingsLabel = Platform.OS === 'ios' ? 'iOS Settings' : 'App Settings';
  const isUnavailable = state === 'unavailable';
  const isPermanentOrRestricted =
    state === 'denied-permanent' || state === 'restricted';

  const title = isUnavailable
    ? 'Camera Unavailable'
    : state === 'restricted'
      ? 'Camera Access Restricted'
      : 'Camera Access Required';

  const message = isUnavailable
    ? 'Camera hardware could not be accessed on this device or emulator. Check emulator camera settings or import an image from your gallery.'
    : state === 'restricted'
      ? 'Camera access is restricted by device policy or parental controls. You can import an image from your photo library instead.'
      : isPermanentOrRestricted
        ? `ScanSense needs camera access to scan documents and objects. Please enable Camera permission in ${settingsLabel}, then tap Retry.`
        : 'Allow ScanSense to use your camera to scan documents and capture physical objects.';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close"
        style={[
          styles.closeButton,
          { backgroundColor: theme.backgroundElement },
        ]}
      >
        <Ionicons name="close" size={22} color={theme.text} />
      </Pressable>

      <View
        style={[
          styles.iconBox,
          { backgroundColor: theme.backgroundElement },
        ]}
      >
        <Ionicons
          name={isUnavailable ? 'videocam-off-outline' : 'camera-outline'}
          size={36}
          color={theme.accent}
        />
      </View>

      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.message, { color: theme.textSecondary }]}>
        {message}
      </Text>

      <View style={styles.actions}>
        {!isUnavailable && !isPermanentOrRestricted ? (
          <Pressable
            onPress={onRequestPermission}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={styles.primaryButtonText}>Allow Camera Access</Text>
          </Pressable>
        ) : null}

        {isPermanentOrRestricted ? (
          <Pressable
            onPress={onOpenSettings}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={styles.primaryButtonText}>Open {settingsLabel}</Text>
          </Pressable>
        ) : null}

        {onRetry && (isUnavailable || isPermanentOrRestricted) ? (
          <Pressable
            onPress={onRetry}
            style={({ pressed }) => [
              styles.secondaryButton,
              {
                backgroundColor: theme.backgroundElement,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name="refresh-outline" size={18} color={theme.text} />
            <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
              Retry Camera Check
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={onImportFromLibrary}
          style={({ pressed }) => [
            styles.secondaryButton,
            {
              backgroundColor: theme.backgroundElement,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="images-outline" size={18} color={theme.text} />
          <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
            Import from Photo Library
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  closeButton: {
    position: 'absolute',
    top: 56,
    right: Spacing.three,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.four,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: Spacing.two,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
    marginBottom: Spacing.four,
  },
  actions: {
    width: '100%',
    maxWidth: 320,
    gap: Spacing.two + 4,
  },
  primaryButton: {
    height: 50,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    height: 50,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
