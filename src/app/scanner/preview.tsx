import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
  normalizeAndCompressCapturedImage,
  processDocumentImage,
} from '@/services/imageProcessingService';
import {
  clearActiveScanDraft,
  getActiveScanDraft,
} from '@/services/scanSessionStore';
import { appendPageToScan, createScan } from '@/services/storageService';
import {
  generateDefaultScanName,
  sanitizeDescription,
  validateScanName,
} from '@/utils/validation';

export default function ScanPreviewScreen() {
  const theme = useTheme();
  const draft = getActiveScanDraft();

  const defaultName = useMemo(
    () => generateDefaultScanName(draft?.mode ?? 'document'),
    [draft?.mode]
  );

  const [objectName, setObjectName] = useState(defaultName);
  const [objectDescription, setObjectDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Saving scan...');

  if (!draft) {
    return (
      <View style={[styles.centerFill, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="image-outline"
          title="No Captured Image"
          description="Take a photo or import an image first to preview and save it."
          actionLabel="Back to Home"
          onAction={() => router.replace('/')}
        />
      </View>
    );
  }

  const isDocument = draft.mode === 'document';
  const detection = draft.detection;

  const handleRetake = () => {
    clearActiveScanDraft();
    router.back();
  };

  const handleContinueToEditor = () => {
    router.push('/scanner/editor');
  };

  const handleSave = async () => {
    if (isSaving) return;

    if (!isDocument) {
      const check = validateScanName(objectName);
      if (!check.valid) {
        Alert.alert('Object Name Required', check.error);
        return;
      }
    }

    setIsSaving(true);
    try {
      if (isDocument) {
        setStatusMessage('Processing document image...');
        const processed = await processDocumentImage({
          imageUri: draft.originalUri,
          corners: draft.corners,
          filter: draft.filter,
          rotationDegrees: draft.rotation,
        });

        if (draft.targetScanId) {
          setStatusMessage('Adding page to document...');
          await appendPageToScan(draft.targetScanId, {
            originalUri: draft.originalUri,
            processedUri: processed.uri,
            corners: draft.corners,
            filter: draft.filter,
            rotation: draft.rotation,
            width: processed.width,
            height: processed.height,
          });
          const scanId = draft.targetScanId;
          clearActiveScanDraft();
          router.replace({ pathname: '/library/details', params: { id: scanId } });
          return;
        }

        const saved = await createScan({
          name: defaultName,
          type: 'document',
          originalImagePath: draft.originalUri,
          processedImagePath: processed.uri,
          filter: draft.filter,
          corners: draft.corners,
          pages: [
            {
              originalUri: draft.originalUri,
              processedUri: processed.uri,
              corners: draft.corners,
              filter: draft.filter,
              rotation: draft.rotation,
              width: processed.width,
              height: processed.height,
            },
          ],
        });

        clearActiveScanDraft();
        router.replace({ pathname: '/library/details', params: { id: saved.id } });
      } else {
        setStatusMessage('Optimizing and saving object...');
        const normalized = await normalizeAndCompressCapturedImage(
          draft.originalUri
        );

        const saved = await createScan({
          name: objectName,
          type: 'object',
          originalImagePath: draft.originalUri,
          processedImagePath: normalized.uri,
          description: sanitizeDescription(objectDescription),
          filter: 'original',
        });

        clearActiveScanDraft();
        router.replace({ pathname: '/library/details', params: { id: saved.id } });
      }
    } catch (error) {
      Alert.alert(
        'Save Failed',
        error instanceof Error
          ? error.message
          : 'Could not save scan to local storage.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Image Preview */}
        <View
          style={[
            styles.imageFrame,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Image
            source={{ uri: draft.processedUri }}
            style={styles.image}
            contentFit="contain"
          />
        </View>

        {/* Processing / Detection Status Card */}
        <View
          style={[
            styles.statusCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.statusRow}>
            <Ionicons
              name={
                isDocument
                  ? detection?.detected
                    ? 'checkmark-circle'
                    : 'scan-outline'
                  : 'cube-outline'
              }
              size={20}
              color={
                isDocument && detection?.detected ? theme.success : theme.accent
              }
            />
            <Text style={[styles.statusTitle, { color: theme.text }]}>
              {isDocument
                ? detection?.detected
                  ? `Document corners detected (${Math.round(
                      (detection.confidence ?? 0) * 100
                    )}% confidence)`
                  : 'Ready for manual corner crop & enhancement'
                : 'Object photo captured'}
            </Text>
          </View>
          <Text style={[styles.statusSub, { color: theme.textSecondary }]}>
            {isDocument
              ? detection?.statusMessage ??
                'You can fine-tune corners, rotate, and apply enhancement filters before saving.'
              : 'Add a name and description below to catalog this object offline.'}
          </Text>
        </View>

        {/* Object Metadata Form */}
        {!isDocument ? (
          <View
            style={[
              styles.formCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Object Name
              </Text>
              <TextInput
                value={objectName}
                onChangeText={setObjectName}
                placeholder="e.g., Mechanical Keyboard, Receipt Box"
                placeholderTextColor={theme.textTertiary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                maxLength={80}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Description (Optional)
              </Text>
              <TextInput
                value={objectDescription}
                onChangeText={setObjectDescription}
                placeholder="Notes, model number, condition, or location..."
                placeholderTextColor={theme.textTertiary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                style={[
                  styles.textArea,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                maxLength={500}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Action Bar */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={handleRetake}
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: theme.backgroundElement,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons name="refresh-outline" size={18} color={theme.text} />
          <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
            Retake
          </Text>
        </Pressable>

        {isDocument ? (
          <Pressable
            onPress={handleContinueToEditor}
            style={({ pressed }) => [
              styles.secondaryBtn,
              {
                backgroundColor: theme.accentSoft,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Ionicons name="crop-outline" size={18} color={theme.accent} />
            <Text style={[styles.secondaryBtnText, { color: theme.accent }]}>
              Edit
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={handleSave}
          disabled={isSaving}
          style={({ pressed }) => [
            styles.primaryBtn,
            { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="checkmark" size={19} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>
            {isDocument ? 'Save' : 'Save Object'}
          </Text>
        </Pressable>
      </View>

      <LoadingOverlay visible={isSaving} message={statusMessage} />
    </KeyboardAvoidingView>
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
    gap: Spacing.three,
    paddingBottom: Spacing.five,
  },
  imageFrame: {
    height: 360,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    padding: Spacing.two,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  statusCard: {
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: 6,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  statusSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  formCard: {
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    height: 46,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  textArea: {
    minHeight: 88,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 15,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two + 4,
    paddingBottom: Spacing.four,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  secondaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  primaryBtn: {
    flex: 1.3,
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
