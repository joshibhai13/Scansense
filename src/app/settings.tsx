import Constants from 'expo-constants';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getCameraCapabilities } from '@/services/cameraService';
import {
  DEFAULT_APP_SETTINGS,
  getAppSettings,
  getScanCounts,
  saveAppSettings,
} from '@/services/storageService';
import { AppSettings, DocumentFilterPreset } from '@/types/scan';
import { formatBytes } from '@/utils/imageUtils';

const FILTER_CHOICES: { id: DocumentFilterPreset; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'enhanced', label: 'Enhanced' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'bw', label: 'B&W Scan' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [storageBytes, setStorageBytes] = useState(0);
  const [totalScans, setTotalScans] = useState(0);

  const capabilities = getCameraCapabilities();

  useEffect(() => {
    Promise.all([getAppSettings(), getScanCounts()])
      .then(([loadedSettings, stats]) => {
        setSettings(loadedSettings);
        setStorageBytes(stats.storageBytes);
        setTotalScans(stats.totalScans);
      })
      .catch(() => {});
  }, []);

  const updateSettings = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveAppSettings(next);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Scanning Preferences */}
      <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
        SCANNING PREFERENCES
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>
              Automatic Document Capture
            </Text>
            <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
              Capture automatically when all 4 corners remain steady
            </Text>
          </View>
          <Switch
            value={settings.autoCaptureEnabled}
            onValueChange={(val) =>
              updateSettings({ autoCaptureEnabled: val })
            }
          />
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>
              Haptic Feedback
            </Text>
            <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
              Tactile confirmation on shutter capture
            </Text>
          </View>
          <Switch
            value={settings.hapticsEnabled}
            onValueChange={(val) => updateSettings({ hapticsEnabled: val })}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.filterBlock}>
          <Text style={[styles.rowTitle, { color: theme.text }]}>
            Default Document Filter
          </Text>
          <View style={styles.filterChips}>
            {FILTER_CHOICES.map((opt) => {
              const active = settings.defaultFilter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => updateSettings({ defaultFilter: opt.id })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active
                        ? theme.accent
                        : theme.backgroundElement,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? '#FFFFFF' : theme.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Engine & Capabilities */}
      <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
        DEVICE CAPABILITIES
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: theme.text }]}>
            Native Vision & CoreImage
          </Text>
          <Text
            style={[
              styles.infoValue,
              {
                color: capabilities.nativeVisionAvailable
                  ? theme.success
                  : theme.warning,
              },
            ]}
          >
            {capabilities.nativeVisionAvailable
              ? 'Active (EAS Native Build)'
              : 'Fallback (Expo Go / Web)'}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: theme.text }]}>
            Apple VisionKit Scanner
          </Text>
          <Text style={[styles.infoValue, { color: theme.textSecondary }]}>
            {capabilities.systemDocumentScannerAvailable
              ? 'Supported'
              : 'Unavailable'}
          </Text>
        </View>
      </View>

      {/* Storage & App Info */}
      <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
        STORAGE & ABOUT
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: theme.text }]}>
            Saved Scans
          </Text>
          <Text style={[styles.infoValue, { color: theme.textSecondary }]}>
            {totalScans}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: theme.text }]}>
            Media Storage Used
          </Text>
          <Text style={[styles.infoValue, { color: theme.textSecondary }]}>
            {formatBytes(storageBytes)}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: theme.text }]}>
            App Version
          </Text>
          <Text style={[styles.infoValue, { color: theme.textSecondary }]}>
            {Constants.expoConfig?.version ?? '1.0.0'}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two + 4,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    marginTop: Spacing.two,
    marginLeft: Spacing.one,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.three,
    gap: Spacing.three,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: Spacing.three,
  },
  filterBlock: {
    padding: Spacing.three,
    gap: Spacing.two + 2,
  },
  filterChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
  },
  infoLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
  },
});
