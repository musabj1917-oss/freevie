import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import EmbedPlayer from '@/components/EmbedPlayer';
import VideoPlayer from '@/components/VideoPlayer';
import { Button, Notice, Pill } from '@/components/ui';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import { buildEmbedUrl } from '@/src/player';
import type { Settings, Title } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function toPositiveInt(value: string | string[] | undefined, fallback = 1) {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(String(raw || ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export default function PlayerScreen() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ id?: string; season?: string; episode?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id || '';
  const season = toPositiveInt(params.season, 1);
  const episode = toPositiveInt(params.episode, 1);
  const { width, height } = useWindowDimensions();

  const [title, setTitle] = useState<Title | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [videoError, setVideoError] = useState('');

  const load = useCallback(async () => {
    if (!id) {
      setError('Missing title id.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [titleResult, settingsResult] = await Promise.all([
        api.title(id),
        api.settings().catch(() => null),
      ]);
      setTitle(titleResult.title);
      setSettings(settingsResult?.settings || null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const embedUrl = useMemo(() => {
    if (!title || title.stream_url || !settings) return null;
    return buildEmbedUrl(title, settings, { season, episode });
  }, [title, settings, season, episode]);

  const embedMissing =
    Boolean(title) && !title?.stream_url && settings !== null && !embedUrl;

  const playerWidth = Math.min(Math.max(280, width - 32), layout.maxWidth - 44, Math.round((height - 190) * 1.55));

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.stateText}>Preparing the projector…</Text>
      </View>
    );
  }

  if (!title) {
    return (
      <View style={styles.center}>
        <Ionicons name="videocam-off-outline" size={38} color={colors.textFaint} />
        <Text style={styles.stateTitle}>Couldn’t open the player.</Text>
        <Text style={styles.stateText}>{error || 'The title may no longer exist.'}</Text>
        <Button label="Try again" onPress={load} style={{ marginTop: 16 }} />
        <Button label="Back to Home" variant="ghost" onPress={() => router.replace('/')} style={{ marginTop: 8 }} />
      </View>
    );
  }

  const meta = [
    title.year ? String(title.year) : null,
    title.type === 'tv' ? `S${season} · E${episode}` : 'Film',
    title.genres?.slice(0, 2).join(' · '),
  ]
    .filter(Boolean)
    .join('  ·  ');

  const canHost = Boolean(title.stream_url || embedUrl);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.inner}>
        <View style={[styles.stage, { width: playerWidth, maxWidth: '100%' }]}>
          {title.stream_url ? (
            <VideoPlayer source={title.stream_url} controls autoPlay onError={setVideoError} />
          ) : embedUrl ? (
            <EmbedPlayer url={embedUrl} />
          ) : (
            <View style={styles.emptyStage}>
              <Ionicons name="construct-outline" size={34} color={colors.textFaint} />
              <Text style={styles.emptyStageTitle}>No playable source yet</Text>
              <Text style={styles.emptyStageText}>
                {embedMissing
                  ? 'The host has not configured an embed template for this title type. Add one in host studio, then try again.'
                  : 'This title needs a direct stream or an embed template before it can play.'}
              </Text>
            </View>
          )}
        </View>

        {videoError ? <Notice tone="error" message={videoError} style={{ width: playerWidth, maxWidth: '100%', marginTop: 12 }} /> : null}

        <View style={[styles.info, { width: playerWidth, maxWidth: '100%' }]}>
          <View style={styles.pillRow}>
            <Pill label={title.stream_url ? 'DIRECT STREAM' : 'EMBED PLAYER'} tone="accent" icon="play-circle-outline" />
            <Pill label={title.type === 'tv' ? 'SERIES' : 'FILM'} />
          </View>
          <Text style={[styles.title, { fontSize: width >= 760 ? 38 : 28 }]}>{title.title}</Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
          {title.overview ? (
            <Text style={styles.overview} numberOfLines={5}>
              {title.overview}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Button label="Title details" icon="information-circle-outline" variant="secondary" onPress={() => router.push(`/title/${title.id}`)} />
            {auth.authenticated && canHost ? (
              <Button
                label="Start a watch party"
                icon="people-outline"
                onPress={() => router.push({ pathname: '/watch', params: { titleId: String(title.id) } })}
              />
            ) : null}
          </View>

          {title.stream_url ? (
            <Text style={styles.note}>
              Streaming directly from the Internet Archive. Use a watch party for host-controlled, synchronized playback.
            </Text>
          ) : (
            <Text style={styles.note}>
              This title plays through the host-configured embed template. In watch parties, embed playback stays aligned with the host’s start and resync signals.
            </Text>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 42 },
  inner: { width: '100%', maxWidth: layout.maxWidth, alignItems: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  stateTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  stateText: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 8, textAlign: 'center' },
  stage: {
    aspectRatio: 16 / 9,
    backgroundColor: '#000000',
    borderRadius: radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyStage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
  emptyStageTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 10 },
  emptyStageText: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginTop: 6, textAlign: 'center', maxWidth: 420 },
  info: { marginTop: 20 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
  title: { color: colors.text, fontFamily: displayFont, fontWeight: '700', letterSpacing: -0.7, lineHeight: 44 },
  meta: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 6 },
  overview: { color: colors.text, opacity: 0.9, fontSize: 14, lineHeight: 22, marginTop: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  note: { color: colors.textFaint, fontSize: 12, lineHeight: 18, marginTop: 16 },
});
