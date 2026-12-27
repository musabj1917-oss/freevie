import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Chip, Notice, Pill, SectionHeading, TextField } from '@/components/ui';
import { ApiError, api } from '@/src/api';
import { useAuth } from '@/src/auth';
import type { CreateTitleInput, Settings, TitleType } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

type Msg = { tone: 'success' | 'error' | 'info' | 'warning'; text: string } | null;

const EMPTY_CUSTOM: CreateTitleInput = {
  type: 'movie',
  title: '',
  external_id: '',
  year: '',
  overview: '',
  poster_url: '',
  genres: '',
  stream_url: '',
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export default function ProfileScreen() {
  const router = useRouter();
  const auth = useAuth();
  const { width } = useWindowDimensions();
  const isWide = width >= 1020;
  const pad = width < 460 ? 16 : 22;

  const [settings, setSettings] = useState<Settings | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [stats, setStats] = useState<{ total: number; genres: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');

  const [saving, setSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<Msg>(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoverMsg, setDiscoverMsg] = useState<Msg>(null);

  const [showCustom, setShowCustom] = useState(false);
  const [custom, setCustom] = useState<CreateTitleInput>(EMPTY_CUSTOM);
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<Msg>(null);

  const handleAuthError = useCallback(
    async (error: unknown, setMessage: (message: Msg) => void) => {
      if (error instanceof ApiError && error.status === 401) {
        await auth.signOut();
        setSessionNotice('Your host session expired. Sign in again from Home to reopen host studio.');
        setMessage(null);
        return true;
      }
      setMessage({ tone: 'error', text: errorMessage(error) });
      return false;
    },
    [auth]
  );

  const loadHostData = useCallback(async () => {
    if (!auth.token) return;
    setLoading(true);
    setLoadError('');
    try {
      const [settingsResult, homeResult] = await Promise.all([api.settings(), api.home()]);
      setSettings(settingsResult.settings);
      setForm(settingsResult.settings);
      setStats({ total: homeResult.total, genres: homeResult.genres.length });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await auth.signOut();
        setSessionNotice('Your host session expired. Sign in again from Home to reopen host studio.');
      } else {
        setLoadError(errorMessage(error));
      }
    } finally {
      setLoading(false);
    }
  }, [auth]);

  useEffect(() => {
    if (auth.authenticated) {
      setSessionNotice('');
      loadHostData();
    } else {
      setSettings(null);
      setForm(null);
      setStats(null);
    }
  }, [auth.authenticated, loadHostData]);

  const updateForm = useCallback((key: keyof Settings, value: string) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }, []);

  const updateCustom = useCallback((key: keyof CreateTitleInput, value: string) => {
    setCustom((current) => ({ ...current, [key]: value }));
  }, []);

  const saveSettings = useCallback(async () => {
    if (!auth.token || !form) return;
    setSaving(true);
    setSettingsMsg(null);
    try {
      const result = await api.saveSettings(auth.token, form);
      setSettings(result.settings);
      setForm(result.settings);
      setSettingsMsg({ tone: 'success', text: 'Player settings saved. New rooms and players use them right away.' });
    } catch (error) {
      await handleAuthError(error, setSettingsMsg);
    } finally {
      setSaving(false);
    }
  }, [auth.token, form, handleAuthError]);

  const runDiscovery = useCallback(async () => {
    if (!auth.token) return;
    setDiscovering(true);
    setDiscoverMsg(null);
    try {
      const result = await api.discover(auth.token, 12);
      setStats((current) => (current ? { ...current, total: current.total + result.added } : current));
      setDiscoverMsg({
        tone: result.added > 0 ? 'success' : 'info',
        text:
          result.added > 0
            ? `Added ${result.added} new ${result.added === 1 ? 'title' : 'titles'} to the catalog (${result.scanned} scanned). Look for them in Explore on Home.`
            : `No new titles this pass — all ${result.scanned} candidates were already in the catalog or filtered out.`,
      });
    } catch (error) {
      await handleAuthError(error, setDiscoverMsg);
    } finally {
      setDiscovering(false);
    }
  }, [auth.token, handleAuthError]);

  const addCustomTitle = useCallback(async () => {
    if (!auth.token) return;
    if (!custom.title.trim() || !custom.external_id.trim()) {
      setAddMsg({ tone: 'error', text: 'Title and external ID are required.' });
      return;
    }
    setAdding(true);
    setAddMsg(null);
    try {
      const result = await api.createTitle(auth.token, {
        ...custom,
        title: custom.title.trim(),
        external_id: custom.external_id.trim(),
      });
      setStats((current) => (current ? { ...current, total: current.total + 1 } : current));
      setCustom({ ...EMPTY_CUSTOM, type: custom.type });
      setAddMsg({
        tone: 'success',
        text: `Added “${result.title.title}”. Find it in Explore on Home, or host it from Watch.`,
      });
    } catch (error) {
      await handleAuthError(error, setAddMsg);
    } finally {
      setAdding(false);
    }
  }, [auth.token, custom, handleAuthError]);

  if (!auth.ready) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} size="large" />
          <Text style={styles.centerText}>Checking your session…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!auth.authenticated) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.signedOutScroll}>
          <View style={styles.signedOutCard}>
            <View style={styles.signedOutIcon}>
              <Ionicons name="person-outline" size={28} color={colors.textMuted} />
            </View>
            <Text style={styles.eyebrow}>PROFILE</Text>
            <Text style={styles.signedOutTitle}>Your seat is saved.</Text>
            <Text style={styles.signedOutBody}>
              Viewers never need an account to join a watch party. Host tools — embed templates, custom titles and catalog auto-discovery — unlock after you sign in as host on the Home tab.
            </Text>
            {sessionNotice ? <Notice tone="warning" message={sessionNotice} style={{ marginTop: 16 }} /> : null}
            <View style={styles.signedOutActions}>
              <Button label="Go to Home to sign in" icon="home-outline" onPress={() => router.push('/')} fullWidth />
              <Button label="Open watch parties" icon="people-outline" variant="ghost" onPress={() => router.push('/watch')} fullWidth />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={[styles.inner, { paddingHorizontal: pad }]}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.eyebrow}>HOST STUDIO</Text>
                <Text style={[styles.heading, { fontSize: isWide ? 40 : 30 }]}>Run the show.</Text>
                <Text style={styles.subheading}>
                  Configure the generic embed player, add titles and keep the catalog fresh. This studio only appears after host sign-in.
                </Text>
              </View>
              <Button label="Sign out" icon="log-out-outline" variant="ghost" compact onPress={auth.signOut} />
            </View>

            {loadError ? (
              <View style={{ marginBottom: 16 }}>
                <Notice tone="error" message={loadError} />
                <Button label="Try again" variant="secondary" compact onPress={loadHostData} style={{ marginTop: 10 }} />
              </View>
            ) : null}

            {loading && !form ? (
              <View style={styles.loadingBlock}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.centerText}>Loading host tools…</Text>
              </View>
            ) : form ? (
              <View style={[styles.columns, isWide && styles.columnsWide]}>
                <View style={[styles.card, isWide && { flex: 1.12 }]}>
                  <View style={styles.cardHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <SectionHeading
                        title="Embed player"
                        subtitle="Generic templates for titles without a direct stream. Placeholders: {id}, {external_id}, {season}, {episode}, {start}."
                      />
                    </View>
                    <Pill label="GLOBAL" icon="extension-puzzle-outline" />
                  </View>

                  <TextField
                    label="Site name"
                    value={form.site_name}
                    onChangeText={(value) => updateForm('site_name', value)}
                    placeholder="Freevie"
                    maxLength={80}
                  />
                  <TextField
                    label="Tagline"
                    value={form.site_tagline}
                    onChangeText={(value) => updateForm('site_tagline', value)}
                    placeholder="Watch together."
                    maxLength={140}
                  />
                  <TextField
                    label="Movie embed template"
                    value={form.movie_embed_template}
                    onChangeText={(value) => updateForm('movie_embed_template', value)}
                    placeholder="https://player.example.com/embed/{id}"
                    autoCapitalize="none"
                    autoCorrect={false}
                    multiline
                    hint="Used for movie-type titles with no stream URL. Leave blank if you only play direct streams."
                  />
                  <TextField
                    label="TV embed template"
                    value={form.tv_embed_template}
                    onChangeText={(value) => updateForm('tv_embed_template', value)}
                    placeholder="https://player.example.com/embed/tv/{id}/{season}/{episode}"
                    autoCapitalize="none"
                    autoCorrect={false}
                    multiline
                    hint="Used for series titles. {season} and {episode} are replaced by the selected episode."
                  />
                  <TextField
                    label="Extra query string"
                    value={form.embed_query}
                    onChangeText={(value) => updateForm('embed_query', value)}
                    placeholder="autoplay=1"
                    autoCapitalize="none"
                    autoCorrect={false}
                    hint="Appended to every embed URL. Do not include the leading question mark."
                  />

                  {settingsMsg ? <Notice tone={settingsMsg.tone} message={settingsMsg.text} style={{ marginBottom: 12 }} /> : null}
                  <Button
                    label="Save player settings"
                    icon="save-outline"
                    onPress={saveSettings}
                    loading={saving}
                    disabled={!settings}
                    fullWidth
                  />
                </View>

                <View style={[styles.sideColumn, isWide && { flex: 0.88 }]}>
                  <View style={styles.card}>
                    <View style={styles.cardHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <SectionHeading
                          title="Catalog"
                          subtitle="Auto-discovery pulls public-domain films from the Internet Archive and skips anything already in the catalog."
                        />
                      </View>
                      <Ionicons name="library-outline" size={22} color={colors.textMuted} />
                    </View>

                    <View style={styles.statRow}>
                      <View style={styles.statBox}>
                        <Text style={styles.statNum}>{stats ? stats.total : '—'}</Text>
                        <Text style={styles.statLabel}>TITLES</Text>
                      </View>
                      <View style={styles.statBox}>
                        <Text style={styles.statNum}>{stats ? stats.genres : '—'}</Text>
                        <Text style={styles.statLabel}>GENRES</Text>
                      </View>
                      <View style={[styles.statBox, { flex: 1.4 }]}>
                        <View style={styles.autoRow}>
                          <View style={styles.autoDot} />
                          <Text style={styles.autoText}>DAILY CRON</Text>
                        </View>
                        <Text style={styles.statLabel}>AUTO-ADDS NEW TITLES</Text>
                      </View>
                    </View>

                    {discoverMsg ? <Notice tone={discoverMsg.tone} message={discoverMsg.text} style={{ marginBottom: 12 }} /> : null}
                    <Button
                      label="Run auto-discovery now"
                      icon="sparkles-outline"
                      variant="secondary"
                      onPress={runDiscovery}
                      loading={discovering}
                      fullWidth
                    />
                    <Text style={styles.smallNote}>
                      Each pass scans up to 12 candidates. Finds appear in Explore immediately — no redeploy needed.
                    </Text>
                  </View>

                  <View style={styles.card}>
                    <View style={styles.cardHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <SectionHeading
                          title="Custom title"
                          subtitle="Add a film or series that isn’t in the catalog. Leave the stream blank to use your embed templates."
                        />
                      </View>
                      <Button
                        label={showCustom ? 'Hide' : 'Add'}
                        icon={showCustom ? 'chevron-up' : 'add'}
                        variant="ghost"
                        compact
                        onPress={() => {
                          setShowCustom((value) => !value);
                          setAddMsg(null);
                        }}
                      />
                    </View>

                    {showCustom ? (
                      <>
                        <Text style={styles.fieldLabel}>TYPE</Text>
                        <View style={styles.typeRow}>
                          {(['movie', 'tv'] as TitleType[]).map((type) => (
                            <Chip
                              key={type}
                              label={type === 'tv' ? 'TV series' : 'Movie'}
                              active={custom.type === type}
                              onPress={() => updateCustom('type', type)}
                            />
                          ))}
                        </View>
                        <TextField
                          label="Title"
                          value={custom.title}
                          onChangeText={(value) => updateCustom('title', value)}
                          placeholder="e.g. The Silent Orchard"
                          maxLength={160}
                        />
                        <TextField
                          label="External ID"
                          value={custom.external_id}
                          onChangeText={(value) => updateCustom('external_id', value)}
                          placeholder="the-silent-orchard"
                          autoCapitalize="none"
                          autoCorrect={false}
                          hint="Letters, numbers, dots, dashes, underscores. Becomes {id} in the embed template."
                        />
                        <View style={styles.twoFields}>
                          <TextField
                            label="Year"
                            value={custom.year}
                            onChangeText={(value) => updateCustom('year', value.replace(/[^0-9]/g, '').slice(0, 4))}
                            placeholder="1954"
                            keyboardType="number-pad"
                            containerStyle={{ flex: 1 }}
                          />
                          <TextField
                            label="Genres"
                            value={custom.genres}
                            onChangeText={(value) => updateCustom('genres', value)}
                            placeholder="Drama, Noir"
                            containerStyle={{ flex: 2 }}
                          />
                        </View>
                        <TextField
                          label="Stream URL (optional)"
                          value={custom.stream_url}
                          onChangeText={(value) => updateCustom('stream_url', value)}
                          placeholder="https://example.com/film.mp4"
                          autoCapitalize="none"
                          autoCorrect={false}
                          hint="Direct video URL. If empty, the matching embed template is used."
                        />
                        <TextField
                          label="Poster URL (optional)"
                          value={custom.poster_url}
                          onChangeText={(value) => updateCustom('poster_url', value)}
                          placeholder="https://example.com/poster.jpg"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        <TextField
                          label="Overview (optional)"
                          value={custom.overview}
                          onChangeText={(value) => updateCustom('overview', value)}
                          placeholder="A short synopsis…"
                          multiline
                          maxLength={2000}
                        />
                        {addMsg ? <Notice tone={addMsg.tone} message={addMsg.text} style={{ marginBottom: 12 }} /> : null}
                        <Button
                          label="Add title to catalog"
                          icon="add-circle-outline"
                          onPress={addCustomTitle}
                          loading={adding}
                          fullWidth
                        />
                      </>
                    ) : null}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  scrollContent: { alignItems: 'center', paddingBottom: 40 },
  inner: { width: '100%', maxWidth: layout.maxWidth, paddingTop: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { color: colors.textMuted, fontSize: 13, marginTop: 12, textAlign: 'center' },
  loadingBlock: { alignItems: 'center', paddingVertical: 60 },
  signedOutScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  signedOutCard: {
    width: '100%',
    maxWidth: 520,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: 24,
    alignItems: 'center',
  },
  signedOutIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 8 },
  signedOutTitle: { color: colors.text, fontFamily: displayFont, fontSize: 30, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' },
  signedOutBody: { color: colors.textMuted, fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 10 },
  signedOutActions: { alignSelf: 'stretch', gap: 10, marginTop: 22 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 20 },
  heading: { color: colors.text, fontFamily: displayFont, fontWeight: '700', letterSpacing: -0.8 },
  subheading: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 8, maxWidth: 620 },
  columns: { gap: 16 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  sideColumn: { gap: 16 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: 20,
    marginBottom: 16,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  statBox: {
    flex: 1,
    minWidth: 86,
    backgroundColor: colors.bgRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  statNum: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  statLabel: { color: colors.textFaint, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  autoRow: { flexDirection: 'row', alignItems: 'center', height: 30 },
  autoDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success, marginRight: 6 },
  autoText: { color: colors.success, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  smallNote: { color: colors.textFaint, fontSize: 12, lineHeight: 18, marginTop: 10 },
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 7,
  },
  typeRow: { flexDirection: 'row', marginBottom: 14 },
  twoFields: { flexDirection: 'row', gap: 10 },
});
