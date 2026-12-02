import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { doesLocalFileExist } from '@/services/storageService';
import { ScanItem } from '@/types/scan';
import { formatScanDate } from '@/utils/imageUtils';

interface ScanCardProps {
  scan: ScanItem;
  variant?: 'grid' | 'list';
  onPress: () => void;
}

export function ScanCard({ scan, variant = 'grid', onPress }: ScanCardProps) {
  const theme = useTheme();
  const hasImage = doesLocalFileExist(scan.processedImagePath);
  const isDocument = scan.type === 'document';

  if (variant === 'list') {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.listCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.listThumb,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          {hasImage ? (
            <Image
              source={{ uri: scan.processedImagePath }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : (
            <Ionicons
              name={isDocument ? 'document-text-outline' : 'cube-outline'}
              size={24}
              color={theme.textSecondary}
            />
          )}
        </View>

        <View style={styles.listBody}>
          <Text
            style={[styles.title, { color: theme.text }]}
            numberOfLines={1}
          >
            {scan.name}
          </Text>
          <View style={styles.metaRow}>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: isDocument
                    ? theme.accentSoft
                    : theme.successSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: isDocument ? theme.accent : theme.success },
                ]}
              >
                {isDocument
                  ? scan.pageCount > 1
                    ? `${scan.pageCount} Pages`
                    : 'Document'
                  : 'Object'}
              </Text>
            </View>
            <Text
              style={[styles.dateText, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {formatScanDate(scan.createdAt)}
            </Text>
          </View>
          {!isDocument && scan.description ? (
            <Text
              style={[styles.description, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {scan.description}
            </Text>
          ) : null}
        </View>

        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.textTertiary}
        />
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.gridCard,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.86 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.gridThumb,
          { backgroundColor: theme.backgroundElement },
        ]}
      >
        {hasImage ? (
          <Image
            source={{ uri: scan.processedImagePath }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <Ionicons
            name={isDocument ? 'document-text-outline' : 'cube-outline'}
            size={32}
            color={theme.textSecondary}
          />
        )}
        <View
          style={[
            styles.gridBadge,
            {
              backgroundColor: 'rgba(17, 24, 39, 0.72)',
            },
          ]}
        >
          <Ionicons
            name={isDocument ? 'document-text' : 'cube'}
            size={11}
            color="#FFFFFF"
          />
          <Text style={styles.gridBadgeText}>
            {isDocument && scan.pageCount > 1
              ? `${scan.pageCount}p`
              : isDocument
                ? 'Doc'
                : 'Object'}
          </Text>
        </View>
      </View>

      <View style={styles.gridFooter}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {scan.name}
        </Text>
        <Text
          style={[styles.dateText, { color: theme.textSecondary }]}
          numberOfLines={1}
        >
          {formatScanDate(scan.createdAt)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gridCard: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  gridThumb: {
    width: '100%',
    aspectRatio: 0.85,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBadge: {
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  gridBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  gridFooter: {
    padding: Spacing.two + 4,
    gap: 3,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.two + 4,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.three,
  },
  listThumb: {
    width: 58,
    height: 68,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listBody: {
    flex: 1,
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  dateText: {
    fontSize: 12,
  },
  description: {
    fontSize: 12,
    marginTop: 1,
  },
});
