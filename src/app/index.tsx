import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { ScanCard } from '@/components/ScanCard';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getScanCounts, listScans } from '@/services/storageService';
import { ScanItem } from '@/types/scan';
import { formatBytes } from '@/utils/imageUtils';

export default function HomeScreen() {
  const theme = useTheme();
  const [recentDocs, setRecentDocs] = useState<ScanItem[]>([]);
  const [recentObjects, setRecentObjects] = useState<ScanItem[]>([]);
  const [counts, setCounts] = useState({
    totalDocuments: 0,
    totalObjects: 0,
    totalScans: 0,
    storageBytes: 0,
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [docs, objs, stats] = await Promise.all([
        listScans({ filter: 'document', sortOrder: 'newest', limit: 4 }),
        listScans({ filter: 'object', sortOrder: 'newest', limit: 4 }),
        getScanCounts(),
      ]);
      setRecentDocs(docs);
      setRecentObjects(objs);
      setCounts(stats);
    } catch (error) {
      console.warn('Failed to load home dashboard data:', error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        {/* Header with ScanSense Logo & Settings */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View
              style={[
                styles.logoBadge,
                { backgroundColor: theme.accent },
              ]}
            >
              <Ionicons name="scan-outline" size={22} color="#FFFFFF" />
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.text }]}>
                ScanSense
              </Text>
              <Text
                style={[styles.brandTagline, { color: theme.textSecondary }]}
              >
                Smart Document & Object Scanner
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityLabel="Open Settings"
            style={({ pressed }) => [
              styles.iconButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="settings-outline" size={20} color={theme.text} />
          </Pressable>
        </View>

        {/* Primary Capture Actions */}
        <View style={styles.primaryActions}>
          <Pressable
            onPress={() => router.push('/scanner/document')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: theme.accent,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <View style={styles.actionIconWrap}>
              <Ionicons name="document-text-outline" size={26} color="#FFFFFF" />
            </View>
            <Text style={styles.actionTitleLight}>Scan Document</Text>
            <Text style={styles.actionSubLight}>
              Edge detection, perspective crop & PDF
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/scanner/object')}
            style={({ pressed }) => [
              styles.actionCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderWidth: StyleSheet.hairlineWidth,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.actionIconWrap,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Ionicons name="cube-outline" size={26} color={theme.accent} />
            </View>
            <Text style={[styles.actionTitleDark, { color: theme.text }]}>
              Scan Object
            </Text>
            <Text
              style={[styles.actionSubDark, { color: theme.textSecondary }]}
            >
              Capture physical items with notes
            </Text>
          </Pressable>
        </View>

        {/* Stats Strip */}
        <View
          style={[
            styles.statsCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: theme.text }]}>
              {counts.totalDocuments}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
              Documents
            </Text>
          </View>
          <View
            style={[styles.statDivider, { backgroundColor: theme.border }]}
          />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: theme.text }]}>
              {counts.totalObjects}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
              Objects
            </Text>
          </View>
          <View
            style={[styles.statDivider, { backgroundColor: theme.border }]}
          />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: theme.text }]}>
              {formatBytes(counts.storageBytes)}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
              Local Storage
            </Text>
          </View>
        </View>

        {/* Complete Library Button */}
        <Pressable
          onPress={() => router.push('/library')}
          style={({ pressed }) => [
            styles.libraryBanner,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View style={styles.libraryBannerLeft}>
            <View
              style={[
                styles.libraryIcon,
                { backgroundColor: theme.accentSoft },
              ]}
            >
              <Ionicons name="folder-open-outline" size={20} color={theme.accent} />
            </View>
            <View>
              <Text style={[styles.libraryTitle, { color: theme.text }]}>
                Complete Scan Library
              </Text>
              <Text
                style={[styles.librarySub, { color: theme.textSecondary }]}
              >
                {counts.totalScans === 0
                  ? 'No saved scans yet'
                  : `Browse all ${counts.totalScans} saved scan${counts.totalScans === 1 ? '' : 's'}`}
              </Text>
            </View>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.textTertiary}
          />
        </Pressable>

        {/* Recent Documents Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Recent Documents
            </Text>
            {recentDocs.length > 0 ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/library', params: { filter: 'document' } })
                }
              >
                <Text style={[styles.sectionLink, { color: theme.accent }]}>
                  See All
                </Text>
              </Pressable>
            ) : null}
          </View>

          {recentDocs.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <EmptyState
                icon="document-text-outline"
                title="No documents scanned yet"
                description="Tap Scan Document to capture pages with automatic edge detection."
              />
            </View>
          ) : (
            <View style={styles.listStack}>
              {recentDocs.map((doc) => (
                <ScanCard
                  key={doc.id}
                  scan={doc}
                  variant="list"
                  onPress={() =>
                    router.push({
                      pathname: '/library/details',
                      params: { id: doc.id },
                    })
                  }
                />
              ))}
            </View>
          )}
        </View>

        {/* Recent Objects Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Recent Objects
            </Text>
            {recentObjects.length > 0 ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/library', params: { filter: 'object' } })
                }
              >
                <Text style={[styles.sectionLink, { color: theme.accent }]}>
                  See All
                </Text>
              </Pressable>
            ) : null}
          </View>

          {recentObjects.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <EmptyState
                icon="cube-outline"
                title="No objects captured yet"
                description="Tap Scan Object to photograph physical items and catalog them offline."
              />
            </View>
          ) : (
            <View style={styles.listStack}>
              {recentObjects.map((obj) => (
                <ScanCard
                  key={obj.id}
                  scan={obj}
                  variant="list"
                  onPress={() =>
                    router.push({
                      pathname: '/library/details',
                      params: { id: obj.id },
                    })
                  }
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.one,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 4,
  },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  brandTagline: {
    fontSize: 13,
    fontWeight: '400',
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActions: {
    flexDirection: 'row',
    gap: Spacing.two + 4,
  },
  actionCard: {
    flex: 1,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    minHeight: 146,
    justifyContent: 'space-between',
  },
  actionIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.three,
  },
  actionTitleLight: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  actionSubLight: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  actionTitleDark: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  actionSubDark: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  libraryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  libraryBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  libraryIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  libraryTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  librarySub: {
    fontSize: 13,
    marginTop: 2,
  },
  section: {
    gap: Spacing.two + 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sectionLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listStack: {
    gap: Spacing.two,
  },
});
