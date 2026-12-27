import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

import { TitleCard } from '@/components/TitleCard';
import { Button, Notice, SectionHeading, TextField } from '@/components/ui';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import type { Title } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

const VIEWER_NAME_KEY = 'freevie.viewer.name';
const HOST_NAME_KEY = 'freevie.host.name';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function cleanCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export default function WatchScreen() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ titleId?: string }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const pad = width < 460 ? 16 : 22;

  const [titles, setTitles] = useState<Title[]>([]);
  const [titlesLoading, setTitlesLoading] = useState(false);
  const [titlesError, setTitlesError] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hostName, setHostName] = useState('');
  const [creating, setCreating] = useState(false);
  const [hostError, setHostError] = useState('');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [viewerName, savedHostName] = await Promise.all([
          AsyncStorage.getItem(VIEWER_NAME_KEY),
          AsyncStorage.getItem(HOST_NAME_KEY),
        ]);
        if (viewerName) setName((current) => current || viewerName);
        if (savedHostName) setHostName((current) => current || savedHostName);
      } catch {
        // Stored names are a convenience only.
      }
    })();
  }, []);

  useEffect(() => {
    const raw = Array.isArray(params.titleId) ? params.titleId[0] : params.titleId;
    if (!raw) return;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0) setSelectedId(parsed);
  }, [params.titleId]);

  const loadTitles = useCallback(async () => {
    setTitlesLoading(true);
    setTitlesError('');
    try {
      const result = await api.titles({ sort: 'popular', limit: 60 });
      setTitles(result.titles);
    } catch (error) {
      setTitlesError(errorMessage(error));
    } finally {
      setTitlesLoading(false);
    }
  }, []);

  const titlesRequested = useRef(false);
  useEffect(() => {
    if (auth.authenticated && !titlesRequested.current) {
      titlesRequested.current = true;
      loadTitles();
    }
  }, [auth.authenticated, loadTitles]);

  const selectedTitle = useMemo(
    () => titles.find((item) => item.id === selectedId) || null,
    [titles, selectedId]
  );

  const handleJoin = useCallback(async () => {
    const cleaned = cleanCode(code);
    const displayName = name.trim();
    if (cleaned.length < 4) {
      setJoinError('Enter the room code your host shared.');
      return;
    }
    if (!displayName) {
      setJoinError('Enter a display name so the room knows who you are.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      await AsyncStorage.setItem(VIEWER_NAME_KEY, displayName).catch(() => undefined);
      router.push({ pathname: '/room/[code]', params: { code: cleaned, name: displayName } });
    } catch (error) {
      setJoinError(errorMessage(error));
    } finally {
      setJoining(false);
    }
  }, [code, name, router]);

  const handleCreate = useCallback(async () => {
    if (!auth.authenticated || !auth.token) {
      setHostError('Sign in as host on Home first.');
      return;
    }
    if (!selectedTitle) {
      setHostError('Pick a film or show to host.');
      return;
    }
    const displayName = hostName.trim() || 'Host';
    setCreating(true);
    setHostError('');
    try {
      await AsyncStorage.setItem(HOST_NAME_KEY, displayName).catch(() => undefined);
      const result = await api.createRoom(auth.token, selectedTitle.id, displayName);
      router.push({ pathname: '/room/[code]', params: { code: result.code, host: '1', name: displayName } });
    } catch (error) {
      setHostError(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }, [auth, selectedTitle, hostName, router]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={[styles.inner, { paddingHorizontal: pad }]}>
            <View style={styles.header}>
              <Text style={styles.eyebrow}>SYNCHRONIZED PLAYBACK</Text>
              <Text style={[styles.heading, { fontSize: isWide ? 42 : 32 }]}>Watch together.</Text>
              <Text style={styles.subheading}>
                Host a room for up to 20 people. Everyone presses Ready in the lobby, then the host controls play, pause, seek and resync for the whole party.
              </Text>
            </View>

            <View style={[styles.columns, isWide && styles.columnsWide]}>
              <View style={[styles.card, isWide && styles.cardWide]}>
                <View style={styles.cardIcon}>
                  <Ionicons name="enter-outline" size={22} color={colors.accent} />
                </View>
                <Text style={styles.cardTitle}>Join a watch party</Text>
                <Text style={styles.cardBody}>Got a room code from the host? Pick a display name and jump in. No account needed.</Text>

                <TextField
                  label="Room code"
                  value={code}
                  onChangeText={(value) => setCode(cleanCode(value))}
                  placeholder="ABC123"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                  maxLength={8}
                  style={styles.codeInput}
                  containerStyle={{ marginTop: 18 }}
                  accessibilityLabel="Room code"
                />
                <TextField
                  label="Your name"
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Alex"
                  maxLength={30}
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleJoin}
                  accessibilityLabel="Your display name"
                />
                {joinError ? <Notice tone="error" message={joinError} style={{ marginBottom: 12 }} /> : null}
                <Button label="Join party" icon="log-in-outline" onPress={handleJoin} loading={joining} fullWidth />
              </View>

              <View style={[styles.card, isWide && styles.cardWide]}>
                <View style={styles.cardIcon}>
                  <Ionicons name="people-outline" size={22} color={colors.accent} />
                </View>
                <Text style={styles.cardTitle}>Host a watch party</Text>

                {!auth.ready ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator color={colors.accent} />
                    <Text style={styles.loadingText}>Checking host session…</Text>
                  </View>
                ) : !auth.authenticated ? (
                  <>
                    <Text style={styles.cardBody}>
                      Hosting uses the host sign-in on the main page. Once signed in, you can pick a title here and open a synchronized room.
                    </Text>
                    <Button
                      label="Go to Home to sign in"
                      icon="home-outline"
                      variant="secondary"
                      onPress={() => router.push('/')}
                      fullWidth
                      style={{ marginTop: 16 }}
                    />
                  </>
                ) : (
                  <>
                    <Text style={styles.cardBody}>Pick what everyone is watching, choose your host name, and open the lobby.</Text>

                    {titlesLoading && !titles.length ? (
                      <View style={styles.loadingRow}>
                        <ActivityIndicator color={colors.accent} />
                        <Text style={styles.loadingText}>Loading titles…</Text>
                      </View>
                    ) : titlesError && !titles.length ? (
                      <View style={{ marginTop: 14 }}>
                        <Notice tone="error" message={titlesError} />
                        <Button label="Try again" variant="secondary" compact onPress={loadTitles} style={{ marginTop: 10 }} />
                      </View>
                    ) : titles.length ? (
                      <>
                        <Text style={styles.pickLabel}>CHOOSE A TITLE</Text>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.pickerRow}
                          keyboardShouldPersistTaps="handled">
                          {titles.map((title) => (
                            <TitleCard
                              key={title.id}
                              title={title}
                              width={108}
                              selected={title.id === selectedId}
                              onPress={() => {
                                setSelectedId(title.id);
                                setHostError('');
                              }}
                              showMeta={false}
                            />
                          ))}
                        </ScrollView>
                        <View style={styles.selectedRow}>
                          <Ionicons
                            name={selectedTitle ? 'checkmark-circle' : 'ellipse-outline'}
                            size={17}
                            color={selectedTitle ? colors.success : colors.textFaint}
                          />
                          <Text style={styles.selectedText} numberOfLines={1}>
                            {selectedTitle
                              ? `${selectedTitle.title}${selectedTitle.year ? ` (${selectedTitle.year})` : ''}`
                              : 'Tap a poster to select it'}
                          </Text>
                        </View>
                      </>
                    ) : (
                      <Notice
                        tone="info"
                        message="No titles are in the catalog yet. Run auto-discovery from host studio in Profile, or add a custom title."
                        style={{ marginTop: 14 }}
                      />
                    )}

                    <TextField
                      label="Host name"
                      value={hostName}
                      onChangeText={setHostName}
                      placeholder="Host"
                      maxLength={30}
                      autoCorrect={false}
                      containerStyle={{ marginTop: 16, marginBottom: 14 }}
                      accessibilityLabel="Host display name"
                    />
                    {hostError ? <Notice tone="error" message={hostError} style={{ marginBottom: 12 }} /> : null}
                    <Button
                      label="Create watch party"
                      icon="videocam-outline"
                      onPress={handleCreate}
                      loading={creating}
                      disabled={!selectedTitle}
                      fullWidth
                    />
                  </>
                )}
              </View>
            </View>

            <View style={styles.stepsCard}>
              <SectionHeading title="How a party works" />
              <View style={[styles.stepsRow, isWide && styles.stepsRowWide]}>
                <View style={styles.step}>
                  <Text style={styles.stepNum}>01</Text>
                  <Text style={styles.stepTitle}>Host opens a room</Text>
                  <Text style={styles.stepBody}>Pick any title from the catalog and share the 6-character code.</Text>
                </View>
                <View style={styles.step}>
                  <Text style={styles.stepNum}>02</Text>
                  <Text style={styles.stepTitle}>Everyone gets ready</Text>
                  <Text style={styles.stepBody}>Up to 20 people join the lobby. Once everyone taps Ready, the host starts the film.</Text>
                </View>
                <View style={styles.step}>
                  <Text style={styles.stepNum}>03</Text>
                  <Text style={styles.stepTitle}>Stay in sync</Text>
                  <Text style={styles.stepBody}>Direct films follow the host’s play, pause and seek. Embed titles stay aligned via start and resync.</Text>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  scrollContent: { alignItems: 'center', paddingBottom: 38 },
  inner: { width: '100%', maxWidth: layout.maxWidth },
  header: { paddingTop: 18, paddingBottom: 20 },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.6, marginBottom: 8 },
  heading: { color: colors.text, fontFamily: displayFont, fontWeight: '700', letterSpacing: -1 },
  subheading: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 10, maxWidth: 640 },
  columns: { gap: 16 },
  columnsWide: { flexDirection: 'row', alignItems: 'stretch' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: 20,
  },
  cardWide: { flex: 1 },
  cardIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 13,
  },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  cardBody: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginTop: 7 },
  codeInput: { fontSize: 21, fontWeight: '800', letterSpacing: 5, textAlign: 'center' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
  loadingText: { color: colors.textMuted, fontSize: 13, marginLeft: 9 },
  pickLabel: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginTop: 16, marginBottom: 10 },
  pickerRow: { paddingRight: 8, paddingBottom: 2 },
  selectedRow: { flexDirection: 'row', alignItems: 'center', marginTop: 11, marginBottom: 2 },
  selectedText: { color: colors.text, fontSize: 13, fontWeight: '600', marginLeft: 7, flex: 1 },
  stepsCard: {
    marginTop: 22,
    backgroundColor: colors.bgRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: 20,
  },
  stepsRow: { gap: 18 },
  stepsRowWide: { flexDirection: 'row' },
  step: { flex: 1 },
  stepNum: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  stepTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 5 },
  stepBody: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 5 },
});
