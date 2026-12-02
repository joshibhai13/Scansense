import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { ScanCard } from '@/components/ScanCard';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listScans } from '@/services/storageService';
import {
  LibraryFilter,
  LibrarySortOrder,
  LibraryViewMode,
  ScanItem,
} from '@/types/scan';

export default function LibraryScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ filter?: string }>();

  const initialFilter: LibraryFilter =
    params.filter === 'document' || params.filter === 'object'
      ? params.filter
      : 'all';

  const [filter, setFilter] = useState<LibraryFilter>(initialFilter);
  const [sortOrder, setSortOrder] = useState<LibrarySortOrder>('newest');
  const [viewMode, setViewMode] = useState<LibraryViewMode>('grid');
  const [search, setSearch] = useState('');
  const [scans, setScans] = useState<ScanItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadScans = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listScans({ filter, search, sortOrder });
      setScans(items);
    } catch (error) {
      console.warn('Failed to load library scans:', error);
    } finally {
      setLoading(false);
    }
  }, [filter, search, sortOrder]);

  useFocusEffect(
    useCallback(() => {
      loadScans();
    }, [loadScans])
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Search Bar */}
      <View style={styles.controlsWrap}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search documents and objects..."
            placeholderTextColor={theme.textTertiary}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.textTertiary}
              />
            </Pressable>
          ) : null}
        </View>

        {/* Filter Chips & Sort/View Controls */}
        <View style={styles.toolbarRow}>
          <View style={styles.filterGroup}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'document', label: 'Docs' },
                { id: 'object', label: 'Objects' },
              ] as { id: LibraryFilter; label: string }[]
            ).map((opt) => {
              const active = filter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setFilter(opt.id)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active
                        ? theme.accent
                        : theme.backgroundElement,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? '#FFFFFF' : theme.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.rightControls}>
            <Pressable
              onPress={() =>
                setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))
              }
              style={[
                styles.compactBtn,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Ionicons
                name="swap-vertical-outline"
                size={15}
                color={theme.text}
              />
              <Text style={[styles.compactBtnText, { color: theme.text }]}>
                {sortOrder === 'newest' ? 'Newest' : 'Oldest'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))
              }
              accessibilityLabel="Toggle Grid or List View"
              style={[
                styles.iconOnlyBtn,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Ionicons
                name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
                size={18}
                color={theme.text}
              />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Scans List / Grid */}
      {!loading && scans.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon={search ? 'search-outline' : 'folder-open-outline'}
            title={search ? 'No Matching Scans' : 'Library is Empty'}
            description={
              search
                ? `No saved items match "${search}".`
                : 'Captured documents and objects will appear here for offline viewing and export.'
            }
            actionLabel={search ? 'Clear Search' : 'Scan Document'}
            onAction={() => {
              if (search) {
                setSearch('');
              } else {
                router.push('/scanner/document');
              }
            }}
          />
        </View>
      ) : (
        <FlatList
          key={viewMode}
          data={scans}
          keyExtractor={(item) => item.id}
          numColumns={viewMode === 'grid' ? 2 : 1}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={
            viewMode === 'grid' ? styles.gridRow : undefined
          }
          renderItem={({ item }) => (
            <View style={viewMode === 'grid' ? styles.gridCell : undefined}>
              <ScanCard
                scan={item}
                variant={viewMode}
                onPress={() =>
                  router.push({
                    pathname: '/library/details',
                    params: { id: item.id },
                  })
                }
              />
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  controlsWrap: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two + 4,
    gap: Spacing.two + 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  filterGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
  },
  compactBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  iconOnlyBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two + 4,
  },
  gridRow: {
    gap: Spacing.two + 4,
  },
  gridCell: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
});
