import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Button, Notice, Pill } from '@/components/ui';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import type { Settings, Title } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export default function TitleDetailScreen() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id || '';
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const pad = width < 460 ? 16 : 22;

  const [title, setTitle] = useState<Title | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);

  const load = useCallback(async () => {
    if (!id) {
      setError('Missing title id.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [result, settingsResult] = await Promise.all([
        api.title(id),
        api.settings().catch(() => null),
      ]);
      setTitle(result.title);
      setSettings(settingsResult?.settings || null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setSeason(1);
    setEpisode(1);
    setBackdropFailed(false);
    setPosterFailed(false);
    load();
  }, [load]);

  const watch = useCallback(() => {
    if (!title) return;
    const query = title.type === 'tv' ? `?season=${season}&episode=${episode}` : '';
    router.push(`/player/${title.id}${query}`);
  }, [title, season, episode, router]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.stateText}>Loading title…</Text>
      </View>
    );
  }

  if (!title) {
    return (
      <View style={styles.center}>
        <Ionicons name="film-outline" size={38} color={colors.textFaint} />
        <Text style={styles.stateTitle}>We couldn’t find that title.</Text>
        <Text style={styles.stateText}>{error || 'It may have been removed from the catalog.'}</Text>
        <Button label="Try again" onPress={load} style={{ marginTop: 16 }} />
        <Button label="Back to Home" variant="ghost" onPress={() => router.replace('/')} style={{ marginTop: 8 }} />
      </View>
    );
  }

  const backdrop = title.backdrop_url || title.poster_url;
  const hasEmbed = settings
    ? Boolean(title.type === 'tv' ? settings.tv_embed_template : settings.movie_embed_template)
    : true;
  const playable = Boolean(title.stream_url) || hasEmbed;
  const meta = [
    title.year ? String(title.year) : null,
    title.type === 'tv' ? 'Series' : 'Film',
    title.rating ? `${title.rating.toFixed(1)} / 10` : null,
  ]
    .filter(Boolean)
    .join('  ·  ');
  const backdropSource = backdrop && !backdropFailed ? { uri: backdrop } : undefined;
  const posterSource = title.poster_url && !posterFailed ? { uri: title.poster_url } : undefined;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={[styles.inner, { paddingHorizontal: pad }]}>
        <ImageBackground
          source={backdropSource}
          style={[styles.hero, { height: isWide ? 360 : 250 }]}
          imageStyle={styles.heroImage}
          onError={() => setBackdropFailed(true)}>
          <View style={styles.heroOverlay} />
          <View style={styles.heroContent}>
            <View style={styles.heroPills}>
              <Pill label={title.type === 'tv' ? 'SERIES' : 'FILM'} tone="accent" />
              <Pill label={title.stream_url ? 'FREE STREAM' : 'EMBED PLAYER'} icon="play-circle-outline" />
            </View>
            <Text style={[styles.heroTitle, { fontSize: isWide ? 48 : 32 }]} numberOfLines={3}>
              {title.title}
            </Text>
            {meta ? <Text style={styles.heroMeta}>{meta}</Text> : null}
          </View>
        </ImageBackground>

        <View style={[styles.detailsRow, !isWide && styles.detailsRowMobile]}>
          <View style={[styles.posterWrap, { width: isWide ? 170 : 104 }]}>
            {posterSource ? (
              <ImageBackground
                source={posterSource}
                style={styles.posterImage}
                imageStyle={{ borderRadius: radii.md }}
                onError={() => setPosterFailed(true)}
              />
            ) : (
              <View style={styles.posterFallback}>
                <Ionicons name="film-outline" size={28} color={colors.textFaint} />
              </View>
            )}
          </View>

          <View style={styles.detailsBody}>
            {title.genres?.length ? (
              <View style={styles.genreRow}>
                {title.genres.map((item) => (
                  <View key={item} style={styles.genreChip}>
                    <Text style={styles.genreText}>{item}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.overview}>
              {title.overview || 'No description has been added for this title yet.'}
            </Text>

            {title.type === 'tv' ? (
              <View style={styles.episodeRow}>
                <Text style={styles.episodeLabel}>EPISODE</Text>
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => setSeason((value) => Math.max(1, value - 1))}
                    style={styles.stepButton}
                    accessibilityLabel="Previous season">
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </Pressable>
                  <Text style={styles.stepValue}>S{season}</Text>
                  <Pressable
                    onPress={() => setSeason((value) => value + 1)}
                    style={styles.stepButton}
                    accessibilityLabel="Next season">
                    <Ionicons name="add" size={16} color={colors.text} />
                  </Pressable>
                </View>
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => setEpisode((value) => Math.max(1, value - 1))}
                    style={styles.stepButton}
                    accessibilityLabel="Previous episode">
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </Pressable>
                  <Text style={styles.stepValue}>E{episode}</Text>
                  <Pressable
                    onPress={() => setEpisode((value) => value + 1)}
                    style={styles.stepButton}
                    accessibilityLabel="Next episode">
                    <Ionicons name="add" size={16} color={colors.text} />
                  </Pressable>
                </View>
              </View>
            ) : null}

            {!playable ? (
              <Notice
                tone="warning"
                message="This title doesn’t have a source yet. A host can add an embed template or stream in host studio."
                style={{ marginTop: 14 }}
              />
            ) : null}

            <View style={styles.actionRow}>
              <Button label="Watch now" icon="play" onPress={watch} disabled={!playable} />
              {auth.authenticated ? (
                <Button
                  label="Host a watch party"
                  icon="people-outline"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/watch', params: { titleId: String(title.id) } })}
                />
              ) : null}
            </View>

            {!auth.authenticated ? (
              <Pressable onPress={() => router.push('/')} style={styles.hostHint} accessibilityRole="button">
                <Ionicons name="people-outline" size={15} color={colors.textMuted} />
                <Text style={styles.hostHintText}>
                  Want to host a synchronized party? <Text style={styles.hostHintLink}>Sign in on Home</Text>.
                </Text>
              </Pressable>
            ) : null}

            <View style={styles.sourceNote}>
              <Ionicons
                name={title.stream_url ? 'videocam-outline' : 'extension-puzzle-outline'}
                size={15}
                color={colors.textFaint}
              />
              <Text style={styles.sourceNoteText}>
                {title.stream_url
                  ? 'Streams directly in the Freevie player — best for synchronized watch parties.'
                  : hasEmbed
                    ? 'Plays through the generic embed template configured by the host.'
                    : 'No embed template is configured for this title type yet.'}
              </Text>
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { alignItems: 'center', paddingBottom: 42 },
  inner: { width: '100%', maxWidth: layout.maxWidth, paddingTop: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  stateTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  stateText: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 8, textAlign: 'center' },
  hero: {
    width: '100%',
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.surfaceHigh,
    justifyContent: 'flex-end',
  },
  heroImage: { borderRadius: radii.xl },
  heroOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,7,7,0.62)' },
  heroContent: { padding: 22 },
  heroPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  heroTitle: {
    color: colors.white,
    fontFamily: displayFont,
    fontWeight: '700',
    letterSpacing: -0.9,
    lineHeight: 52,
  },
  heroMeta: {
    color: 'rgba(244,242,238,0.82)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
    textTransform: 'uppercase',
  },
  detailsRow: { flexDirection: 'row', gap: 24, marginTop: 22 },
  detailsRowMobile: { gap: 16 },
  posterWrap: { borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surface, aspectRatio: 2 / 3 },
  posterImage: { flex: 1 },
  posterFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  detailsBody: { flex: 1, minWidth: 0 },
  genreRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  genreChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
    backgroundColor: colors.surface,
  },
  genreText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  overview: { color: colors.text, fontSize: 15, lineHeight: 23, opacity: 0.92 },
  episodeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  episodeLabel: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginRight: 2 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: 4,
  },
  stepButton: { width: 30, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepValue: { color: colors.text, fontSize: 13, fontWeight: '700', minWidth: 32, textAlign: 'center' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  hostHint: { flexDirection: 'row', alignItems: 'center', marginTop: 14, alignSelf: 'flex-start' },
  hostHintText: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginLeft: 7, flexShrink: 1 },
  hostHintLink: { color: colors.accent, fontWeight: '700' },
  sourceNote: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  sourceNoteText: { color: colors.textFaint, fontSize: 12, lineHeight: 18, marginLeft: 8, flex: 1 },
});
