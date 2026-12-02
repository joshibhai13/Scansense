import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  GeneratedPdfResult,
  generateDocumentPdf,
  shareFileUri,
} from '@/services/pdfService';
import { setActiveScanDraft } from '@/services/scanSessionStore';
import {
  deleteScan,
  doesLocalFileExist,
  getScanById,
  updateScanMetadata,
} from '@/services/storageService';
import { ScanItem } from '@/types/scan';
import { formatBytes, formatScanDate } from '@/utils/imageUtils';
import { validateScanName } from '@/utils/validation';

export default function ScanDetailsScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [scan, setScan] = useState<ScanItem | null>(null);
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [lastPdfInfo, setLastPdfInfo] = useState<GeneratedPdfResult | null>(
    null
  );

  // Rename / Edit Metadata modal
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');

  const loadScan = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    try {
      const item = await getScanById(id);
      setScan(item);
      if (item) {
        setDraftName(item.name);
        setDraftDesc(item.description);
      }
    } catch (error) {
      console.warn('Failed to load scan details:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadScan();
    }, [loadScan])
  );

  if (!loading && !scan) {
    return (
      <View style={[styles.centerFill, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="alert-circle-outline"
          title="Scan Not Found"
          description="This scan may have been deleted or moved."
          actionLabel="Back to Library"
          onAction={() => router.replace('/library')}
        />
      </View>
    );
  }

  if (!scan) {
    return <LoadingOverlay visible message="Loading scan..." />;
  }

  const pages = scan.pages && scan.pages.length > 0 ? scan.pages : null;
  const currentPage = pages ? pages[selectedPageIdx] ?? pages[0] : null;
  const activeUri = currentPage
    ? currentPage.processedUri
    : scan.processedImagePath;
  const fileExists = doesLocalFileExist(activeUri);
  const isDocument = scan.type === 'document';

  const handleSaveRename = async () => {
    const check = validateScanName(draftName);
    if (!check.valid) {
      Alert.alert('Invalid Name', check.error);
      return;
    }
    const updated = await updateScanMetadata(scan.id, {
      name: draftName,
      description: isDocument ? scan.description : draftDesc,
    });
    if (updated) {
      setScan(updated);
    }
    setEditModalVisible(false);
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Scan',
      `Are you sure you want to permanently delete "${scan.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusyLabel('Deleting scan...');
            try {
              await deleteScan(scan.id);
              router.replace('/library');
            } catch (error) {
              Alert.alert(
                'Delete Failed',
                error instanceof Error ? error.message : 'Unable to delete scan.'
              );
            } finally {
              setBusyLabel(null);
            }
          },
        },
      ]
    );
  };

  const handleShareImage = async () => {
    if (!fileExists) {
      Alert.alert('File Missing', 'The scan image file could not be found.');
      return;
    }
    setBusyLabel('Preparing image...');
    try {
      await shareFileUri(activeUri, {
        mimeType: 'image/jpeg',
        uti: 'public.jpeg',
        dialogTitle: scan.name,
      });
    } catch (error) {
      Alert.alert(
        'Share Failed',
        error instanceof Error ? error.message : 'Could not share image.'
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportPdf = async () => {
    const pageUris = (
      pages ? pages.map((p) => p.processedUri) : [scan.processedImagePath]
    ).filter((uri) => Boolean(uri));

    if (pageUris.length === 0) {
      Alert.alert(
        'Cannot Export PDF',
        'This scan has no pages available to export.'
      );
      return;
    }

    const missingPages = pageUris.filter((uri) => !doesLocalFileExist(uri));
    if (missingPages.length > 0) {
      Alert.alert(
        'Cannot Export PDF',
        'One or more scanned page images could not be found on disk.'
      );
      return;
    }

    setBusyLabel('Generating PDF...');
    let generated: GeneratedPdfResult;
    try {
      generated = await generateDocumentPdf({
        title: scan.name,
        pageUris,
      });
      setLastPdfInfo(generated);
    } catch (error) {
      setBusyLabel(null);
      Alert.alert(
        'PDF Export Failed',
        error instanceof Error ? error.message : 'Could not generate PDF.'
      );
      return;
    }

    setBusyLabel(null);
    try {
      await shareFileUri(generated.uri, {
        mimeType: 'application/pdf',
        uti: 'com.adobe.pdf',
        dialogTitle: generated.fileName,
      });
    } catch (error) {
      Alert.alert(
        'PDF Saved',
        `Generated ${generated.fileName} (${formatBytes(
          generated.fileSizeBytes
        )}), but system sharing failed: ${
          error instanceof Error ? error.message : 'Unknown sharing error.'
        }`
      );
    }
  };

  const handleReeditPage = () => {
    const page = currentPage;
    setActiveScanDraft({
      mode: 'document',
      originalUri: page ? page.originalUri : scan.originalImagePath,
      processedUri: page ? page.processedUri : scan.processedImagePath,
      corners: page?.corners ?? scan.corners,
      filter: page?.filter ?? scan.filter,
      rotation: page?.rotation ?? 0,
      targetScanId: scan.id,
      targetPageIndex: page ? page.pageIndex : 0,
    });
    router.push('/scanner/editor');
  };

  const handleAddPage = () => {
    router.push({
      pathname: '/scanner/document',
      params: { appendToScanId: scan.id },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Image Preview */}
        <View
          style={[
            styles.previewCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {fileExists ? (
            <Image
              source={{ uri: activeUri }}
              style={styles.previewImage}
              contentFit="contain"
            />
          ) : (
            <View style={styles.missingBox}>
              <Ionicons
                name="warning-outline"
                size={36}
                color={theme.warning}
              />
              <Text style={[styles.missingTitle, { color: theme.text }]}>
                Image File Missing
              </Text>
              <Text
                style={[styles.missingDesc, { color: theme.textSecondary }]}
              >
                The underlying image file could not be found on disk.
              </Text>
            </View>
          )}
        </View>

        {/* Multi-page Strip for Documents */}
        {isDocument && pages && pages.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pageStrip}
          >
            {pages.map((p, idx) => {
              const selected = idx === selectedPageIdx;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedPageIdx(idx)}
                  style={[
                    styles.pageThumbWrap,
                    {
                      borderColor: selected ? theme.accent : theme.border,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                >
                  <Image
                    source={{ uri: p.processedUri }}
                    style={styles.pageThumb}
                    contentFit="cover"
                  />
                  <View style={styles.pageNumBadge}>
                    <Text style={styles.pageNumText}>{idx + 1}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Metadata Card */}
        <View
          style={[
            styles.metaCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.titleRow}>
            <Text style={[styles.scanTitle, { color: theme.text }]}>
              {scan.name}
            </Text>
            <Pressable
              onPress={() => setEditModalVisible(true)}
              style={[
                styles.renameChip,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Ionicons name="pencil-outline" size={14} color={theme.accent} />
              <Text style={[styles.renameText, { color: theme.accent }]}>
                {isDocument ? 'Rename' : 'Edit'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                Type
              </Text>
              <Text style={[styles.metaValue, { color: theme.text }]}>
                {isDocument ? 'Document' : 'Physical Object'}
              </Text>
            </View>

            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                Created
              </Text>
              <Text style={[styles.metaValue, { color: theme.text }]}>
                {formatScanDate(scan.createdAt)}
              </Text>
            </View>

            {isDocument ? (
              <View style={styles.metaItem}>
                <Text
                  style={[styles.metaLabel, { color: theme.textSecondary }]}
                >
                  Pages / Filter
                </Text>
                <Text style={[styles.metaValue, { color: theme.text }]}>
                  {scan.pageCount} page{scan.pageCount === 1 ? '' : 's'} ·{' '}
                  {scan.filter.toUpperCase()}
                </Text>
              </View>
            ) : null}
          </View>

          {!isDocument ? (
            <View
              style={[
                styles.descBlock,
                { borderTopColor: theme.border },
              ]}
            >
              <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                Description
              </Text>
              <Text style={[styles.descText, { color: theme.text }]}>
                {scan.description || 'No description added.'}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Last Generated PDF Summary */}
        {lastPdfInfo ? (
          <Pressable
            onPress={() =>
              shareFileUri(lastPdfInfo.uri, {
                mimeType: 'application/pdf',
                uti: 'com.adobe.pdf',
                dialogTitle: lastPdfInfo.fileName,
              }).catch((err) =>
                Alert.alert(
                  'Share Failed',
                  err instanceof Error
                    ? err.message
                    : 'Could not open share sheet.'
                )
              )
            }
            style={[
              styles.pdfInfoCard,
              {
                backgroundColor: theme.successSoft,
                borderColor: theme.success,
              },
            ]}
          >
            <Ionicons
              name="document-attach-outline"
              size={20}
              color={theme.success}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pdfTitle, { color: theme.text }]}>
                PDF Ready: {lastPdfInfo.fileName}
              </Text>
              <Text style={[styles.pdfSub, { color: theme.textSecondary }]}>
                {lastPdfInfo.pageCount} page
                {lastPdfInfo.pageCount === 1 ? '' : 's'} ·{' '}
                {formatBytes(lastPdfInfo.fileSizeBytes)} · Tap to share
              </Text>
            </View>
            <Ionicons name="share-outline" size={18} color={theme.success} />
          </Pressable>
        ) : null}

        {/* Actions */}
        <View style={styles.actionsStack}>
          {isDocument ? (
            <Pressable
              onPress={handleExportPdf}
              style={({ pressed }) => [
                styles.primaryAction,
                { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons name="document-outline" size={20} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>
                Export {scan.pageCount > 1 ? `${scan.pageCount}-Page ` : ''}PDF
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.secondaryRow}>
            <Pressable
              onPress={handleShareImage}
              style={({ pressed }) => [
                styles.secondaryAction,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons name="share-outline" size={18} color={theme.text} />
              <Text style={[styles.secondaryActionText, { color: theme.text }]}>
                Share Image
              </Text>
            </Pressable>

            {isDocument ? (
              <Pressable
                onPress={handleReeditPage}
                style={({ pressed }) => [
                  styles.secondaryAction,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Ionicons name="crop-outline" size={18} color={theme.text} />
                <Text
                  style={[styles.secondaryActionText, { color: theme.text }]}
                >
                  Edit Page
                </Text>
              </Pressable>
            ) : null}
          </View>

          {isDocument ? (
            <Pressable
              onPress={handleAddPage}
              style={({ pressed }) => [
                styles.secondaryAction,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                name="add-circle-outline"
                size={18}
                color={theme.accent}
              />
              <Text
                style={[styles.secondaryActionText, { color: theme.accent }]}
              >
                Add Another Page to Document
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleDelete}
            style={({ pressed }) => [
              styles.deleteAction,
              {
                backgroundColor: theme.dangerSoft,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name="trash-outline" size={18} color={theme.danger} />
            <Text style={[styles.deleteText, { color: theme.danger }]}>
              Delete {isDocument ? 'Document' : 'Object'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Rename / Metadata Modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {isDocument ? 'Rename Document' : 'Edit Object Details'}
            </Text>

            <TextInput
              value={draftName}
              onChangeText={setDraftName}
              placeholder="Scan name"
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.backgroundElement,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
              maxLength={80}
            />

            {!isDocument ? (
              <TextInput
                value={draftDesc}
                onChangeText={setDraftDesc}
                placeholder="Object description"
                placeholderTextColor={theme.textTertiary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                style={[
                  styles.modalTextArea,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                maxLength={500}
              />
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setEditModalVisible(false)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.backgroundElement },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.text }]}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveRename}
                style={[styles.modalBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                  Save
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <LoadingOverlay visible={Boolean(busyLabel)} message={busyLabel ?? ''} />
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
  scrollContent: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  previewCard: {
    height: 360,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    padding: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  missingBox: {
    alignItems: 'center',
    gap: 8,
    padding: Spacing.four,
  },
  missingTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  missingDesc: {
    fontSize: 13,
    textAlign: 'center',
  },
  pageStrip: {
    gap: Spacing.two,
  },
  pageThumbWrap: {
    width: 64,
    height: 82,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  pageThumb: {
    width: '100%',
    height: '100%',
  },
  pageNumBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  pageNumText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  metaCard: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  scanTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  renameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  renameText: {
    fontSize: 13,
    fontWeight: '600',
  },
  metaGrid: {
    gap: Spacing.two,
  },
  metaItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  descBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two + 4,
    gap: 4,
  },
  descText: {
    fontSize: 14,
    lineHeight: 20,
  },
  pdfInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 4,
    padding: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pdfTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  pdfSub: {
    fontSize: 12,
    marginTop: 2,
  },
  actionsStack: {
    gap: Spacing.two + 2,
  },
  primaryAction: {
    height: 52,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  secondaryAction: {
    flex: 1,
    height: 48,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  deleteAction: {
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: Spacing.one,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalInput: {
    height: 46,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  modalTextArea: {
    minHeight: 88,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  modalBtn: {
    flex: 1,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
