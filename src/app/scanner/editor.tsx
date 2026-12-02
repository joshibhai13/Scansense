import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { InteractiveCornerOverlay } from '@/components/InteractiveCornerOverlay';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { detectDocumentInStillImage } from '@/services/documentDetectionService';
import {
  getImageDimensions,
  processDocumentImage,
} from '@/services/imageProcessingService';
import {
  clearActiveScanDraft,
  getActiveScanDraft,
  updateActiveScanDraft,
} from '@/services/scanSessionStore';
import {
  appendPageToScan,
  createScan,
  updateScanMetadata,
  updateScanProcessedImage,
} from '@/services/storageService';
import { DocumentCorners, DocumentFilterPreset } from '@/types/scan';
import { getDefaultDocumentCorners } from '@/utils/imageUtils';
import { generateDefaultScanName, validateCorners } from '@/utils/validation';

type PreviewMode = 'corners' | 'processed' | 'original';

const FILTER_OPTIONS: { id: DocumentFilterPreset; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'enhanced', label: 'Enhanced' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'bw', label: 'B&W Scan' },
];

export default function DocumentEditorScreen() {
  const theme = useTheme();
  const draft = getActiveScanDraft();

  const [scanName, setScanName] = useState(
    generateDefaultScanName('document')
  );
  const [corners, setCorners] = useState<DocumentCorners>(
    draft?.corners ?? getDefaultDocumentCorners(0.08)
  );
  const [filter, setFilter] = useState<DocumentFilterPreset>(
    draft?.filter ?? 'enhanced'
  );
  const [rotation, setRotation] = useState<number>(draft?.rotation ?? 0);
  const [processedUri, setProcessedUri] = useState<string>(
    draft?.processedUri ?? draft?.originalUri ?? ''
  );
  const [previewMode, setPreviewMode] = useState<PreviewMode>('corners');
  const [imageDims, setImageDims] = useState({
    width: draft?.width ?? 1000,
    height: draft?.height ?? 1400,
  });
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [isBusy, setIsBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('Applying enhancements...');
  const [processingNotice, setProcessingNotice] = useState<string | null>(null);
  const [hasAppliedProcessing, setHasAppliedProcessing] = useState(false);

  useEffect(() => {
    if (!draft?.originalUri) return;
    getImageDimensions(draft.originalUri)
      .then((dims) => setImageDims(dims))
      .catch(() => {});
  }, [draft?.originalUri]);

  const runProcessingPipeline = useCallback(
    async (
      nextCorners: DocumentCorners,
      nextFilter: DocumentFilterPreset,
      nextRotation: number,
      switchToProcessed: boolean
    ) => {
      if (!draft) return null;
      const validation = validateCorners(nextCorners);
      if (!validation.valid) {
        Alert.alert('Invalid Corners', validation.error);
        return null;
      }

      setBusyLabel('Applying perspective & filters...');
      setIsBusy(true);
      try {
        const result = await processDocumentImage({
          imageUri: draft.originalUri,
          corners: nextCorners,
          filter: nextFilter,
          rotationDegrees: nextRotation,
        });
        setProcessedUri(result.uri);
        setProcessingNotice(result.notice ?? null);
        setHasAppliedProcessing(true);
        updateActiveScanDraft({
          processedUri: result.uri,
          corners: nextCorners,
          filter: nextFilter,
          rotation: nextRotation,
        });
        if (switchToProcessed) {
          setPreviewMode('processed');
        }
        return result.uri;
      } catch (error) {
        Alert.alert(
          'Processing Failed',
          error instanceof Error
            ? error.message
            : 'Unable to process the document image.'
        );
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [draft]
  );

  if (!draft) {
    return (
      <View style={[styles.centerFill, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="document-text-outline"
          title="No Document Selected"
          description="Scan or import a document before opening the editor."
          actionLabel="Go Home"
          onAction={() => router.replace('/')}
        />
      </View>
    );
  }

  const handleStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setStageSize({ width, height });
  };

  const handleSelectFilter = async (nextFilter: DocumentFilterPreset) => {
    setFilter(nextFilter);
    await runProcessingPipeline(corners, nextFilter, rotation, true);
  };

  const handleRotate = async () => {
    const nextRotation = (rotation + 90) % 360;
    setRotation(nextRotation);
    await runProcessingPipeline(corners, filter, nextRotation, true);
  };

  const handleRedetect = async () => {
    setBusyLabel('Detecting document edges...');
    setIsBusy(true);
    try {
      const detected = await detectDocumentInStillImage(draft.originalUri);
      if (detected.detected && detected.corners) {
        setCorners(detected.corners);
        setPreviewMode('corners');
      } else {
        setCorners(getDefaultDocumentCorners(0.08));
        setPreviewMode('corners');
        Alert.alert('No Corners Auto-Detected', detected.statusMessage);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreOriginal = () => {
    setFilter('original');
    setRotation(0);
    setCorners(getDefaultDocumentCorners(0.0));
    setProcessedUri(draft.originalUri);
    setProcessingNotice(null);
    setHasAppliedProcessing(false);
    setPreviewMode('original');
  };

  const handleSave = async () => {
    if (isBusy) return;

    let finalUri = processedUri;
    if (!hasAppliedProcessing || previewMode === 'corners') {
      const generated = await runProcessingPipeline(
        corners,
        filter,
        rotation,
        false
      );
      if (!generated) return;
      finalUri = generated;
    }

    setBusyLabel('Saving document...');
    setIsBusy(true);
    try {
      if (draft.targetScanId && draft.targetPageIndex !== undefined) {
        await updateScanProcessedImage(draft.targetScanId, {
          processedUri: finalUri,
          corners,
          filter,
          rotation,
          pageIndex: draft.targetPageIndex,
        });
        await updateScanMetadata(draft.targetScanId, { name: scanName });
        const scanId = draft.targetScanId;
        clearActiveScanDraft();
        router.replace({ pathname: '/library/details', params: { id: scanId } });
        return;
      }

      if (draft.targetScanId) {
        await appendPageToScan(draft.targetScanId, {
          originalUri: draft.originalUri,
          processedUri: finalUri,
          corners,
          filter,
          rotation,
        });
        const scanId = draft.targetScanId;
        clearActiveScanDraft();
        router.replace({ pathname: '/library/details', params: { id: scanId } });
        return;
      }

      const saved = await createScan({
        name: scanName,
        type: 'document',
        originalImagePath: draft.originalUri,
        processedImagePath: finalUri,
        filter,
        corners,
        pages: [
          {
            originalUri: draft.originalUri,
            processedUri: finalUri,
            corners,
            filter,
            rotation,
          },
        ],
      });
      clearActiveScanDraft();
      router.replace({ pathname: '/library/details', params: { id: saved.id } });
    } catch (error) {
      Alert.alert(
        'Save Failed',
        error instanceof Error
          ? error.message
          : 'Could not save edited document.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const displayedUri =
    previewMode === 'processed' ? processedUri : draft.originalUri;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Mode Switcher: Adjust Corners | Processed | Original */}
      <View style={styles.modeBar}>
        {(
          [
            { id: 'corners', label: 'Adjust Corners' },
            { id: 'processed', label: 'Processed' },
            { id: 'original', label: 'Original' },
          ] as { id: PreviewMode; label: string }[]
        ).map((tab) => {
          const active = previewMode === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={async () => {
                if (tab.id === 'processed' && !hasAppliedProcessing) {
                  await runProcessingPipeline(corners, filter, rotation, true);
                } else {
                  setPreviewMode(tab.id);
                }
              }}
              style={[
                styles.modeChip,
                {
                  backgroundColor: active
                    ? theme.accent
                    : theme.backgroundElement,
                },
              ]}
            >
              <Text
                style={[
                  styles.modeChipText,
                  { color: active ? '#FFFFFF' : theme.text },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Main Preview / Interactive Corner Stage */}
      <View
        style={[styles.stage, { backgroundColor: '#0A0A0C' }]}
        onLayout={handleStageLayout}
      >
        <Image
          source={{ uri: displayedUri }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
        />

        {previewMode === 'corners' ? (
          <InteractiveCornerOverlay
            containerWidth={stageSize.width}
            containerHeight={stageSize.height}
            imageWidth={imageDims.width}
            imageHeight={imageDims.height}
            corners={corners}
            onChangeCorners={(next) => {
              setCorners(next);
              setHasAppliedProcessing(false);
            }}
          />
        ) : null}
      </View>

      {processingNotice ? (
        <View
          style={[
            styles.noticeBanner,
            { backgroundColor: theme.warningSoft },
          ]}
        >
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={theme.warning}
          />
          <Text style={[styles.noticeText, { color: theme.warning }]}>
            {processingNotice}
          </Text>
        </View>
      ) : null}

      {/* Controls Panel */}
      <View
        style={[
          styles.controlsSheet,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        ]}
      >
        {/* Document Name */}
        <TextInput
          value={scanName}
          onChangeText={setScanName}
          placeholder="Document title"
          placeholderTextColor={theme.textTertiary}
          style={[
            styles.nameInput,
            {
              backgroundColor: theme.backgroundElement,
              color: theme.text,
              borderColor: theme.border,
            },
          ]}
          maxLength={80}
        />

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((item) => {
            const active = filter === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => handleSelectFilter(item.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.accentSoft
                      : theme.backgroundElement,
                    borderColor: active ? theme.accent : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterLabel,
                    { color: active ? theme.accent : theme.text },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Tool Buttons + Save */}
        <View style={styles.toolRow}>
          <Pressable
            onPress={handleRotate}
            style={[
              styles.toolIconBtn,
              { backgroundColor: theme.backgroundElement },
            ]}
          >
            <Ionicons name="refresh" size={18} color={theme.text} />
            <Text style={[styles.toolBtnLabel, { color: theme.text }]}>
              Rotate
            </Text>
          </Pressable>

          <Pressable
            onPress={handleRedetect}
            style={[
              styles.toolIconBtn,
              { backgroundColor: theme.backgroundElement },
            ]}
          >
            <Ionicons name="scan-outline" size={18} color={theme.text} />
            <Text style={[styles.toolBtnLabel, { color: theme.text }]}>
              Detect
            </Text>
          </Pressable>

          <Pressable
            onPress={handleRestoreOriginal}
            style={[
              styles.toolIconBtn,
              { backgroundColor: theme.backgroundElement },
            ]}
          >
            <Ionicons name="arrow-undo-outline" size={18} color={theme.text} />
            <Text style={[styles.toolBtnLabel, { color: theme.text }]}>
              Reset
            </Text>
          </Pressable>

          <Pressable
            onPress={handleSave}
            style={({ pressed }) => [
              styles.saveBtn,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
            <Text style={styles.saveBtnText}>Save</Text>
          </Pressable>
        </View>
      </View>

      <LoadingOverlay visible={isBusy} message={busyLabel} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBar: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  modeChip: {
    flex: 1,
    height: 34,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  stage: {
    flex: 1,
    marginHorizontal: Spacing.three,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  controlsSheet: {
    marginTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two + 4,
    paddingBottom: Spacing.four,
    gap: Spacing.two + 4,
  },
  nameInput: {
    height: 42,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    fontSize: 14,
    fontWeight: '500',
  },
  filterRow: {
    gap: Spacing.two,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  toolIconBtn: {
    height: 46,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  toolBtnLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 1,
    height: 46,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
