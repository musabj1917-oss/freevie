import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Title } from '@/src/types';
import { colors, radii } from '@/src/theme';

export function TitleCard({
  title,
  width,
  onPress,
  selected = false,
  showMeta = true,
}: {
  title: Title;
  width: number;
  onPress: () => void;
  selected?: boolean;
  showMeta?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [title.poster_url]);

  const poster = title.poster_url && !failed;
  const meta = [title.year ? String(title.year) : null, title.genres?.[0] || null].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title.title}${title.year ? `, ${title.year}` : ''}`}
      style={({ pressed }) => [{ width }, pressed && { opacity: 0.82 }]}>
      <View style={[styles.posterWrap, selected && styles.posterSelected]}>
        {poster ? (
          <Image
            source={{ uri: title.poster_url }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={styles.fallback}>
            <Ionicons name="film-outline" size={30} color={colors.textFaint} />
            <Text style={styles.fallbackText} numberOfLines={2}>
              {title.title}
            </Text>
          </View>
        )}
        {title.type === 'tv' ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>SERIES</Text>
          </View>
        ) : null}
        {selected ? (
          <View style={styles.selectedMark}>
            <Ionicons name="checkmark" size={16} color={colors.white} />
          </View>
        ) : null}
      </View>
      {showMeta ? (
        <>
          <Text style={styles.title} numberOfLines={2}>
            {title.title}
          </Text>
          {meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  posterWrap: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  posterSelected: {
    borderColor: colors.accent,
    borderWidth: 3,
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: colors.surface,
  },
  fallbackText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 8,
  },
  badge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(7,7,7,0.82)',
    borderRadius: radii.sm,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  badgeText: { color: colors.text, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  selectedMark: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    marginTop: 9,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 3,
  },
});
