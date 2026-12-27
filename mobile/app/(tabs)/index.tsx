import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TitleCard } from '@/components/TitleCard';
import { Button, Chip, Notice, Pill, SectionHeading, TextField } from '@/components/ui';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import type { HomeData, Title } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

const SORTS = [
  { key: 'popular', label: 'Popular' },
  { key: 'recent', label: 'Newest' },
  { key: 'az', label: 'A–Z' },
  { key: 'year', label: 'Year' },
];

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function Logo() {
  return (
    <Text style={styles.logo}>
      Freevie<Text style={{ color: colors.accent }}>.</Text>
    </Text>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const auth = useAuth();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const contentWidth = Math.min(width, layout.maxWidth);
  const pad = width < 460 ? 16 : 22;
  const columns = width >= 1100 ? 5 : width >= 840 ? 4 : width >= 560 ? 3 : 2;
  const gap = width < 460 ? 10 : 14;
  const cardWidth = Math.max(110, Math.floor((contentWidth - pad * 2 - gap * (columns - 1)) / columns));

  const [home, setHome] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [catalog, setCatalog] = useState<Title[]>([]);
  const [total, setTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState('popular');
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const loadHome = useCallback(async () => {
    setError('');
    try {
      const data = await api.home();
      setHome(data);
      setTotal(data.total);
      setCatalog((current) => (current.length ? current : data.popular));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      async () => {
        setCatalogLoading(true);
        setCatalogError('');
        try {
          const result = await api.titles({ q: query.trim(), genre, sort, limit: 60 });
          if (!active) return;
          setCatalog(result.titles);
          setTotal(result.total);
        } catch (err) {
          if (active) setCatalogError(errorMessage(err));
        } finally {
          if (active) setCatalogLoading(false);
        }
      },
      query.trim() ? 320 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, genre, sort, refreshKey]);

  const hero = home?.featured?.[0] || null;
  useEffect(() => {
    setHeroImageFailed(false);
  }, [hero?.id]);

  const genres = useMemo(() => ['All', ...(home?.genres || []).slice(0, 12)], [home?.genres]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadHome();
    setRefreshKey((value) => value + 1);
    setRefreshing(false);
  }, [loadHome]);

  const submitSignIn = useCallback(async () => {
    if (!password) {
      setAuthError('Enter the host password.');
      return;
    }
    setSigningIn(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await auth.signIn(password);
      setPassword('');
      setAuthNotice('Signed in. Open host studio in Profile to manage the catalog and embed player.');
    } catch (err) {
      setAuthError(errorMessage(err));
    } finally {
      setSigningIn(false);
    }
  }, [auth, password]);

  const handleSignOut = useCallback(async () => {
    await auth.signOut();
    setAuthNotice('');
    setAuthError('');
  }, [auth]);

  const heroSource = hero && !heroImageFailed ? { uri: hero.backdrop_url || hero.poster_url } : undefined;
  const heroMeta = hero
    ? [hero.year ? String(hero.year) : null, hero.type === 'tv' ? 'Series' : 'Film', hero.genres?.slice(0, 2).join(' · ')]
        .filter(Boolean)
        .join('  ·  ')
    : '';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surface}
          />
        }>
        <View style={[styles.inner, { paddingHorizontal: pad }]}>
          <View style={styles.topBar}>
            <Logo />
            <View style={styles.topTag}>
              <View style={styles.liveDot} />
              <Text style={styles.topTagText}>WATCH TOGETHER</Text>
            </View>
          </View>

          {loading && !home ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={colors.accent} size="large" />
              <Text style={styles.stateTitle}>Opening the curtain…</Text>
              <Text style={styles.stateBody}>Loading free films from the Freevie catalog.</Text>
            </View>
          ) : error && !home ? (
            <View style={styles.centerState}>
              <Ionicons name="cloud-offline-outline" size={38} color={colors.textFaint} />
              <Text style={styles.stateTitle}>The projector won’t start.</Text>
              <Text style={styles.stateBody}>{error}</Text>
              <Button label="Try again" onPress={loadHome} style={{ marginTop: 18 }} />
            </View>
          ) : (
            <>
              {hero ? (
                <ImageBackground
                  source={heroSource}
                  style={[styles.hero, { height: isWide ? 460 : 440 }]}
                  imageStyle={styles.heroImage}
                  onError={() => setHeroImageFailed(true)}>
                  <View style={styles.heroScrim} />
                  <View style={styles.heroBottomScrim} />
                  <View style={[styles.heroContent, isWide && { maxWidth: 620 }]}>
                    <Pill label="FEATURED" tone="accent" icon="sparkles" />
                    <Text style={[styles.heroTitle, { fontSize: isWide ? 52 : 36 }]} numberOfLines={2}>
                      {hero.title}
                    </Text>
                    {heroMeta ? <Text style={styles.heroMeta}>{heroMeta}</Text> : null}
                    {hero.overview ? (
                      <Text style={styles.heroOverview} numberOfLines={isWide ? 3 : 2}>
                        {hero.overview}
                      </Text>
                    ) : null}
                    <View style={styles.heroActions}>
                      <Button label="Watch now" icon="play" onPress={() => router.push(`/player/${hero.id}`)} />
                      <Button
                        label="Details"
                        icon="information-circle-outline"
                        variant="secondary"
                        onPress={() => router.push(`/title/${hero.id}`)}
                      />
                      {auth.authenticated ? (
                        <Button
                          label="Host a party"
                          icon="people-outline"
                          variant="ghost"
                          onPress={() => router.push({ pathname: '/watch', params: { titleId: String(hero.id) } })}
                        />
                      ) : null}
                    </View>
                  </View>
                </ImageBackground>
              ) : null}

              <View style={[styles.hostCard, isWide && styles.hostCardWide]}>
                <View style={styles.hostCopy}>
                  <Text style={styles.eyebrow}>HOST ACCESS</Text>
                  <Text style={styles.hostTitle}>
                    {auth.authenticated ? 'You’re signed in as host.' : 'Hosting a watch party?'}
                  </Text>
                  <Text style={styles.hostBody}>
                    {auth.authenticated
                      ? 'Manage embed templates, add custom titles and run auto-discovery from host studio in Profile.'
                      : 'Sign in here to unlock host studio, start rooms and control synchronized playback. Viewers never need an account.'}
                  </Text>
                </View>

                {auth.authenticated ? (
                  <View style={[styles.hostRow, !isWide && { marginTop: 14 }]}>
                    <Button
                      label="Open host studio"
                      icon="construct-outline"
                      compact
                      onPress={() => router.push('/profile')}
                    />
                    <Button
                      label="Sign out"
                      variant="ghost"
                      compact
                      onPress={handleSignOut}
                      style={{ marginLeft: 8 }}
                    />
                  </View>
                ) : auth.hostConfigured === false ? (
                  <View style={{ flex: isWide ? 1 : undefined, marginTop: isWide ? 0 : 14 }}>
                    <Notice
                      tone="warning"
                      message="Host access is not configured on this deployment yet. Add the required environment variables, then refresh."
                    />
                  </View>
                ) : (
                  <View style={[styles.hostForm, !isWide && { marginTop: 14 }]}>
                    <TextField
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Host password"
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="password"
                      returnKeyType="go"
                      onSubmitEditing={submitSignIn}
                      containerStyle={styles.hostField}
                      accessibilityLabel="Host password"
                    />
                    <Button
                      label="Sign in"
                      onPress={submitSignIn}
                      loading={signingIn}
                      compact
                      style={styles.hostSubmit}
                    />
                  </View>
                )}
              </View>
              {authError ? <Notice tone="error" message={authError} style={{ marginTop: 10 }} /> : null}
              {authNotice ? <Notice tone="success" message={authNotice} style={{ marginTop: 10 }} /> : null}

              <View style={styles.exploreHeader}>
                <SectionHeading
                  title="Explore"
                  subtitle={
                    catalogLoading
                      ? 'Updating titles…'
                      : `${total} ${total === 1 ? 'title' : 'titles'} in the catalog`
                  }
                  right={catalogLoading ? <ActivityIndicator color={colors.accent} style={{ marginBottom: 4 }} /> : undefined}
                />
                <View style={styles.searchBox}>
                  <Ionicons name="search" size={18} color={colors.textFaint} style={{ marginRight: 9 }} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search films, genres and descriptions"
                    placeholderTextColor={colors.textFaint}
                    style={styles.searchInput}
                    returnKeyType="search"
                    autoCorrect={false}
                    accessibilityLabel="Search the catalog"
                  />
                  {query ? (
                    <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
                      <Ionicons name="close-circle" size={18} color={colors.textFaint} />
                    </Pressable>
                  ) : null}
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                  keyboardShouldPersistTaps="handled">
                  {genres.map((item) => {
                    const value = item === 'All' ? '' : item;
                    return (
                      <Chip
                        key={item}
                        label={item}
                        active={genre === value}
                        onPress={() => setGenre(value)}
                      />
                    );
                  })}
                </ScrollView>

                <View style={styles.sortRow}>
                  <Text style={styles.sortLabel}>SORT</Text>
                  <View style={styles.sortChips}>
                    {SORTS.map((item) => (
                      <Chip
                        key={item.key}
                        label={item.label}
                        active={sort === item.key}
                        onPress={() => setSort(item.key)}
                      />
                    ))}
                  </View>
                </View>
              </View>

              {catalogError ? (
                <Notice
                  tone="error"
                  message={catalogError}
                  style={{ marginBottom: spacing.lg }}
                />
              ) : null}

              {catalogLoading && !catalog.length ? (
                <View style={styles.inlineState}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={styles.inlineStateText}>Finding something good…</Text>
                </View>
              ) : catalog.length ? (
                <View style={[styles.grid, { columnGap: gap, rowGap: 20 }]}>
                  {catalog.map((title) => (
                    <TitleCard
                      key={title.id}
                      title={title}
                      width={cardWidth}
                      onPress={() => router.push(`/title/${title.id}`)}
                    />
                  ))}
                </View>
              ) : !catalogLoading ? (
                <View style={styles.inlineState}>
                  <Ionicons name="film-outline" size={32} color={colors.textFaint} />
                  <Text style={styles.inlineStateTitle}>No titles found</Text>
                  <Text style={styles.inlineStateText}>
                    {query.trim()
                      ? `Nothing matches “${query.trim()}”. Try a different search or clear the filters.`
                      : 'This shelf is empty right now. Try another genre.'}
                  </Text>
                  {query.trim() || genre ? (
                    <Button
                      label="Clear filters"
                      variant="secondary"
                      compact
                      onPress={() => {
                        setQuery('');
                        setGenre('');
                        setSort('popular');
                      }}
                      style={{ marginTop: 14 }}
                    />
                  ) : null}
                </View>
              ) : null}

              <View style={styles.footer}>
                <Logo />
                <Text style={styles.footerText}>
                  Public-domain films, discovered automatically. Watch together with up to 20 friends.
                </Text>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  scrollContent: { alignItems: 'center', paddingBottom: 34 },
  inner: { width: '100%', maxWidth: layout.maxWidth },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 16,
  },
  logo: {
    color: colors.text,
    fontFamily: displayFont,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  topTag: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginRight: 7 },
  topTagText: { color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  hero: {
    width: '100%',
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.surfaceHigh,
    justifyContent: 'flex-end',
  },
  heroImage: { borderRadius: radii.xl },
  heroScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,7,7,0.32)' },
  heroBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '72%',
    backgroundColor: 'rgba(7,7,7,0.76)',
  },
  heroContent: { padding: 22, paddingBottom: 24 },
  heroTitle: {
    color: colors.white,
    fontFamily: displayFont,
    fontWeight: '700',
    letterSpacing: -1,
    lineHeight: 54,
    marginTop: 12,
  },
  heroMeta: {
    color: 'rgba(244,242,238,0.82)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
    textTransform: 'uppercase',
  },
  heroOverview: {
    color: 'rgba(244,242,238,0.8)',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
    maxWidth: 560,
  },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 18, gap: 10 },
  hostCard: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 18,
  },
  hostCardWide: { flexDirection: 'row', alignItems: 'center', gap: 24, paddingHorizontal: 22, paddingVertical: 20 },
  hostCopy: { flex: 1 },
  eyebrow: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 6 },
  hostTitle: { color: colors.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  hostBody: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 5, maxWidth: 560 },
  hostRow: { flexDirection: 'row', alignItems: 'center' },
  hostForm: { flexDirection: 'row', alignItems: 'flex-start', flex: 1, maxWidth: 390 },
  hostField: { flex: 1, marginBottom: 0 },
  hostSubmit: { marginLeft: 8, height: 46 },
  exploreHeader: { marginTop: 28 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 15,
    height: 46,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    paddingVertical: 10,
    minWidth: 0,
  },
  chipRow: { paddingBottom: 4, paddingRight: 8 },
  sortRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 4 },
  sortLabel: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginRight: 10 },
  sortChips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
  centerState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 100, paddingHorizontal: 20 },
  stateTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 18, textAlign: 'center' },
  stateBody: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 8, textAlign: 'center', maxWidth: 420 },
  inlineState: { alignItems: 'center', paddingVertical: 56, paddingHorizontal: 20 },
  inlineStateTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 12 },
  inlineStateText: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8, maxWidth: 380 },
  footer: { alignItems: 'center', marginTop: 46, paddingTop: 26, borderTopWidth: 1, borderTopColor: colors.border },
  footerText: { color: colors.textFaint, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 8, maxWidth: 460 },
});
