import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmbedPlayer from '@/components/EmbedPlayer';
import VideoPlayer from '@/components/VideoPlayer';
import type { VideoPlayerHandle } from '@/components/playerTypes';
import { Button, Notice, Pill, TextField } from '@/components/ui';
import { ApiError, api } from '@/src/api';
import { useAuth } from '@/src/auth';
import { buildEmbedUrl, formatTime, positionAt } from '@/src/player';
import type { Room, RoomMember, Settings } from '@/src/types';
import { colors, displayFont, layout, radii, spacing } from '@/src/theme';

const VIEWER_ID_KEY = 'freevie.viewer.id';
const VIEWER_NAME_KEY = 'freevie.viewer.name';
const HOST_NAME_KEY = 'freevie.host.name';
const MEMBER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

type Phase = 'loading' | 'needName' | 'joining' | 'joined' | 'error' | 'hostExpired';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function cleanCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function randomViewerId() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'v_';
  for (let i = 0; i < 28; i += 1) id += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${id}${Date.now().toString(36)}`;
}

function initialOf(name: string) {
  return String(name || '?').trim().charAt(0).toUpperCase() || '?';
}

function sortMembers(members: RoomMember[]) {
  return [...members].sort((a, b) => {
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export default function RoomScreen() {
  const router = useRouter();
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ code?: string; name?: string; host?: string }>();
  const rawCode = Array.isArray(params.code) ? params.code[0] : params.code || '';
  const rawName = Array.isArray(params.name) ? params.name[0] : params.name || '';
  const hostParam = (Array.isArray(params.host) ? params.host[0] : params.host) === '1';
  const code = cleanCode(rawCode || '');
  const pad = width < 460 ? 14 : 22;
  const isWide = width >= 760;

  const [phase, setPhase] = useState<Phase>('loading');
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [pollWarning, setPollWarning] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [copied, setCopied] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const [durationMs, setDurationMs] = useState(0);
  const [seekWidth, setSeekWidth] = useState(0);
  const [embedSettings, setEmbedSettings] = useState<Settings | null>(null);
  const [embedSettingsError, setEmbedSettingsError] = useState('');

  const videoRef = useRef<VideoPlayerHandle | null>(null);
  const memberIdRef = useRef('');
  const roomRef = useRef<Room | null>(null);
  const joinedRef = useRef(false);
  const offsetRef = useRef(0);
  const appliedEpochRef = useRef(-1);
  const gestureRef = useRef(false);
  const initKeyRef = useRef('');

  const setGesture = useCallback((value: boolean) => {
    gestureRef.current = value;
    setNeedsGesture(value);
  }, []);

  const applyRoom = useCallback((next: Room) => {
    roomRef.current = next;
    offsetRef.current = next.serverNow - Date.now();
    setRoom(next);
  }, []);

  const loadEmbedSettings = useCallback(async () => {
    setEmbedSettingsError('');
    try {
      const result = await api.settings();
      setEmbedSettings(result.settings);
    } catch (err) {
      setEmbedSettingsError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (!code || !auth.ready) return;
    const initKey = `${code}:${hostParam ? 'host' : 'viewer'}:${auth.authenticated ? 'auth' : 'guest'}`;
    if (initKeyRef.current === initKey) return;
    initKeyRef.current = initKey;
    let cancelled = false;

    (async () => {
      if (hostParam) {
        if (!auth.authenticated || !auth.token) {
          if (!cancelled) setPhase('hostExpired');
          return;
        }
        memberIdRef.current = 'host';
        let savedHostName = '';
        try {
          savedHostName = (await AsyncStorage.getItem(HOST_NAME_KEY)) || '';
        } catch {
          savedHostName = '';
        }
        const displayName = (rawName || savedHostName || 'Host').trim().slice(0, 30) || 'Host';
        if (!cancelled) setNameInput(displayName);
        try {
          const result = await api.joinRoom(code, 'host', displayName, auth.token);
          if (cancelled) return;
          applyRoom(result.room);
          joinedRef.current = true;
          setPhase('joined');
        } catch (err) {
          if (cancelled) return;
          if (err instanceof ApiError && err.status === 401) {
            setPhase('hostExpired');
          } else {
            setError(errorMessage(err));
            setPhase('error');
          }
        }
        return;
      }

      let storedId = '';
      let storedName = '';
      try {
        const values = await Promise.all([
          AsyncStorage.getItem(VIEWER_ID_KEY),
          AsyncStorage.getItem(VIEWER_NAME_KEY),
        ]);
        storedId = values[0] || '';
        storedName = values[1] || '';
      } catch {
        storedId = '';
        storedName = '';
      }
      if (cancelled) return;
      const memberId = MEMBER_ID_PATTERN.test(storedId) ? storedId : randomViewerId();
      memberIdRef.current = memberId;
      if (memberId !== storedId) AsyncStorage.setItem(VIEWER_ID_KEY, memberId).catch(() => undefined);
      const desiredName = (rawName || storedName || '').trim().slice(0, 30);
      setNameInput(desiredName);
      if (!desiredName) {
        setPhase('needName');
        return;
      }
      try {
        const result = await api.joinRoom(code, memberId, desiredName);
        if (cancelled) return;
        applyRoom(result.room);
        joinedRef.current = true;
        setPhase('joined');
        AsyncStorage.setItem(VIEWER_NAME_KEY, desiredName).catch(() => undefined);
      } catch (err) {
        if (cancelled) return;
        setError(errorMessage(err));
        setPhase('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, auth.ready, auth.authenticated, auth.token, hostParam, rawName, applyRoom]);

  useEffect(
    () => () => {
      const id = memberIdRef.current;
      if (joinedRef.current && id && id !== 'host') {
        api.leaveRoom(code, id).catch(() => undefined);
      }
    },
    [code]
  );

  const handleManualJoin = useCallback(async () => {
    if (!code) return;
    const hostMode = hostParam && auth.authenticated;
    let displayName = nameInput.trim().slice(0, 30);
    if (!hostMode && !displayName) {
      setNameError('Enter a display name so everyone knows who’s watching.');
      return;
    }
    if (hostMode && !displayName) displayName = 'Host';
    setNameError('');
    setError('');
    setPhase('joining');
    try {
      const result = await api.joinRoom(code, memberIdRef.current, displayName, hostMode ? auth.token : null);
      applyRoom(result.room);
      joinedRef.current = true;
      setPhase('joined');
      AsyncStorage.setItem(hostMode ? HOST_NAME_KEY : VIEWER_NAME_KEY, displayName).catch(() => undefined);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setPhase('hostExpired');
      } else {
        setError(errorMessage(err));
        setPhase('error');
      }
    }
  }, [code, hostParam, auth.authenticated, auth.token, nameInput, applyRoom]);

  const ended = room?.status === 'ended';

  useEffect(() => {
    if (phase !== 'joined' || ended || !room) return;
    let active = true;
    let inFlight = false;
    let failures = 0;
    const timer = setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api.room(code, memberIdRef.current);
        if (!active) return;
        failures = 0;
        setPollWarning(false);
        applyRoom(result.room);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          joinedRef.current = false;
          roomRef.current = null;
          setRoom(null);
          setError('This watch party has ended or expired.');
          setPhase('error');
          return;
        }
        failures += 1;
        if (failures >= 3) setPollWarning(true);
      } finally {
        inFlight = false;
      }
    }, 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [phase, ended, code, applyRoom]);

  useEffect(() => {
    if (phase === 'joined' && room && room.playback.kind === 'embed' && !embedSettings && !embedSettingsError) {
      loadEmbedSettings();
    }
  }, [phase, room, embedSettings, embedSettingsError, loadEmbedSettings]);

  useEffect(() => {
    if (phase !== 'joined' || room?.status !== 'live') return;
    const timer = setInterval(() => {
      setNowTick(Date.now());
      const latest = roomRef.current;
      if (latest?.playback.kind === 'video') {
        const duration = videoRef.current?.getDurationMs() || 0;
        if (duration > 0) setDurationMs((current) => (Math.abs(current - duration) > 400 ? duration : current));
      }
    }, 500);
    return () => clearInterval(timer);
  }, [phase, room?.status]);

  useEffect(() => {
    if (
      phase !== 'joined' ||
      !room ||
      room.status !== 'live' ||
      room.playback.kind !== 'video'
    ) {
      return;
    }
    if (appliedEpochRef.current === room.playback.epoch) return;
    appliedEpochRef.current = room.playback.epoch;
    const playback = room.playback;
    const player = videoRef.current;
    if (!player) return;
    const target = positionAt(playback, Date.now() + offsetRef.current);
    player.seekToMs(target);
    if (playback.playing) {
      player
        .play()
        .then(() => setGesture(false))
        .catch(() => {
          if (roomRef.current?.playback.playing) setGesture(true);
        });
    } else {
      player.pause();
      setGesture(false);
    }
  }, [phase, room, setGesture]);

  useEffect(() => {
    if (
      phase !== 'joined' ||
      !room ||
      room.status !== 'live' ||
      room.playback.kind !== 'video'
    ) {
      return;
    }
    const timer = setInterval(() => {
      const latest = roomRef.current;
      const player = videoRef.current;
      if (!latest || !player || latest.status !== 'live' || latest.playback.kind !== 'video') return;
      if (!latest.playback.playing || gestureRef.current) return;
      const target = positionAt(latest.playback, Date.now() + offsetRef.current);
      const current = player.getCurrentTimeMs();
      if (current > 0 && Math.abs(current - target) > 2500) player.seekToMs(target);
    }, 1500);
    return () => clearInterval(timer);
  }, [phase, room]);

  const sendAction = useCallback(
    async (action: string, value?: number | string, ready?: boolean) => {
      if (!roomRef.current) return;
      const hostOnly = action !== 'ready';
      if (hostOnly && !auth.token) {
        setPhase('hostExpired');
        return;
      }
      setActionError('');
      setActionBusy(action);
      try {
        const body = hostOnly
          ? { memberId: 'host', action, value }
          : { memberId: memberIdRef.current, action: 'ready', ready: Boolean(ready) };
        const result = await api.roomAction(code, body, hostOnly ? auth.token : null);
        applyRoom(result.room);
        if (result.room.status === 'ended') joinedRef.current = false;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setPhase('hostExpired');
        } else if (err instanceof ApiError && (err.status === 404 || err.status === 410)) {
          joinedRef.current = false;
          setError(errorMessage(err));
          setPhase('error');
        } else {
          setActionError(errorMessage(err));
        }
      } finally {
        setActionBusy(null);
      }
    },
    [auth.token, code, applyRoom]
  );

  const copyInvite = useCallback(async () => {
    const link =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/room/${code}`
        : `freevie://room/${code}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        await Share.share({ message: `Join my Freevie watch party!\nRoom code: ${code}\n${link}` });
      }
    } catch {
      setActionError(`Could not share automatically. Send the room code ${code} to your friends.`);
    }
  }, [code]);

  const leaveParty = useCallback(() => {
    joinedRef.current = false;
    api.leaveRoom(code, memberIdRef.current).catch(() => undefined);
    if (router.canGoBack()) router.back();
    else router.replace('/watch');
  }, [code, router]);

  const currentPosition = useCallback(() => {
    const latest = roomRef.current;
    const player = videoRef.current;
    if (player) {
      const position = player.getCurrentTimeMs();
      if (position > 0) return Math.round(position);
    }
    if (!latest) return 0;
    return Math.round(positionAt(latest.playback, Date.now() + offsetRef.current));
  }, []);

  const joinPlayback = useCallback(async () => {
    const latest = roomRef.current;
    const player = videoRef.current;
    if (!latest || !player) return;
    const target = positionAt(latest.playback, Date.now() + offsetRef.current);
    player.seekToMs(target);
    try {
      await player.play();
      setGesture(false);
    } catch {
      setActionError('Your browser is still blocking playback. Tap the player once more to allow it.');
    }
  }, [setGesture]);

  const handleSeekPress = useCallback(
    (event: GestureResponderEvent) => {
      if (!roomRef.current || durationMs <= 0 || seekWidth <= 0) return;
      const ratio = Math.min(1, Math.max(0, event.nativeEvent.locationX / seekWidth));
      const target = Math.round(ratio * durationMs);
      sendAction('seek', target);
    },
    [durationMs, seekWidth, sendAction]
  );

  const myId = memberIdRef.current;
  const isHost = Boolean(room && myId === room.hostId);
  const me = useMemo(
    () => room?.members.find((member) => member.id === myId) || null,
    [room, myId]
  );
  const members = useMemo(() => (room ? sortMembers(room.members) : []), [room]);
  const allReady = Boolean(room && room.members.length > 0 && room.members.every((member) => member.ready));
  const positionMs = room ? positionAt(room.playback, nowTick + offsetRef.current) : 0;
  const progressPct = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const embedUrl =
    room && embedSettings && !room.title.stream_url ? buildEmbedUrl(room.title, embedSettings) : null;
  const roomPoster = room?.title.poster_url && !posterFailed ? { uri: room.title.poster_url } : null;

  if (phase === 'loading' || (phase === 'joining' && !room)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.centerText}>Opening the room…</Text>
      </View>
    );
  }

  if (phase === 'hostExpired') {
    return (
      <View style={styles.center}>
        <View style={styles.stateIcon}>
          <Ionicons name="lock-closed-outline" size={30} color={colors.warning} />
        </View>
        <Text style={styles.stateTitle}>Host sign-in needed</Text>
        <Text style={styles.stateText}>
          Your host session expired. Go to Home, sign in with the host password again, then rejoin this room to keep controlling playback.
        </Text>
        <Button label="Go to Home" icon="home-outline" onPress={() => router.replace('/')} style={{ marginTop: 18 }} />
        {auth.authenticated ? (
          <Button label="Try again" variant="secondary" onPress={handleManualJoin} style={{ marginTop: 10 }} />
        ) : null}
      </View>
    );
  }

  if (phase === 'needName') {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.namingScroll, { paddingBottom: 24 + insets.bottom }]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.namingCard}>
          <View style={styles.stateIcon}>
            <Ionicons name="people-outline" size={26} color={colors.accent} />
          </View>
          <Text style={styles.namingEyebrow}>ROOM {code}</Text>
          <Text style={styles.namingTitle}>You’re invited to watch together.</Text>
          <Text style={styles.namingBody}>
            Pick a display name for the lobby. The host will start the film once everyone is ready.
          </Text>
          <TextField
            label="Your name"
            value={nameInput}
            onChangeText={(value) => {
              setNameInput(value);
              setNameError('');
            }}
            placeholder="e.g. Alex"
            maxLength={30}
            autoFocus
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={handleManualJoin}
            error={nameError}
            containerStyle={{ marginTop: 18, width: '100%' }}
            accessibilityLabel="Your display name"
          />
          <Button label="Join the lobby" icon="log-in-outline" onPress={handleManualJoin} fullWidth />
        </View>
      </ScrollView>
    );
  }

  if (phase === 'error' || !room) {
    return (
      <View style={styles.center}>
        <View style={styles.stateIcon}>
          <Ionicons name="alert-circle-outline" size={30} color={colors.danger} />
        </View>
        <Text style={styles.stateTitle}>Couldn’t join this party</Text>
        <Text style={styles.stateText}>{error || 'The room may have ended or the code is incorrect.'}</Text>
        <Button
          label="Try again"
          icon="refresh-outline"
          onPress={memberIdRef.current ? handleManualJoin : () => router.replace('/watch')}
          style={{ marginTop: 18 }}
        />
        <Button label="Open watch parties" variant="ghost" onPress={() => router.replace('/watch')} style={{ marginTop: 10 }} />
      </View>
    );
  }

  if (room.status === 'ended') {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.endedScroll, { paddingBottom: 30 + insets.bottom }]}>
        <View style={styles.endedCard}>
          <View style={styles.stateIcon}>
            <Ionicons name="flag-outline" size={28} color={colors.accent} />
          </View>
          <Text style={styles.endedEyebrow}>PARTY ENDED</Text>
          <Text style={styles.endedTitle}>That’s a wrap.</Text>
          <Text style={styles.endedBody}>
            The watch party for <Text style={{ color: colors.text, fontWeight: '700' }}>{room.title.title}</Text> has ended. Start another room whenever you like — no redeploy needed.
          </Text>
          <Text style={styles.endedCode}>ROOM {room.code}</Text>
          <Button label="Open watch parties" icon="people-outline" onPress={() => router.replace('/watch')} fullWidth />
          <Button label="Back to Home" variant="ghost" onPress={() => router.replace('/')} fullWidth style={{ marginTop: 10 }} />
        </View>
      </ScrollView>
    );
  }

  const playing = room.playback.playing;
  const hostMode = isHost;
  const live = room.status === 'live';
  const titleMeta = [
    room.title.year ? String(room.title.year) : null,
    Array.isArray(room.title.genres) ? (room.title.genres as string[]).slice(0, 2).join(' · ') : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 26 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={[styles.inner, { paddingHorizontal: pad, maxWidth: layout.maxWidth }]}>
          <View style={styles.roomTop}>
            <View style={styles.roomTopLeft}>
              <View style={styles.codeChip}>
                <Text style={styles.codeLabel}>ROOM</Text>
                <Text style={styles.codeText}>{room.code}</Text>
              </View>
              <Pill
                label={room.status === 'lobby' ? 'LOBBY' : 'LIVE'}
                icon={room.status === 'lobby' ? 'time-outline' : 'radio-button-on'}
                tone={room.status === 'lobby' ? 'default' : 'accent'}
              />
              <Pill label={`${room.members.length} / ${room.maxMembers}`} icon="people-outline" />
            </View>
            <View style={styles.roomTopActions}>
              <Button
                label={copied ? 'Copied!' : Platform.OS === 'web' ? 'Copy invite' : 'Share invite'}
                icon={copied ? 'checkmark' : 'share-outline'}
                variant="secondary"
                compact
                onPress={copyInvite}
              />
              {!hostMode ? (
                <Button label="Leave" icon="exit-outline" variant="ghost" compact onPress={leaveParty} />
              ) : null}
            </View>
          </View>

          <View style={styles.titleRow}>
            <View style={styles.roomPosterWrap}>
              {roomPoster ? (
                <Image
                  source={roomPoster}
                  style={styles.roomPoster}
                  resizeMode="cover"
                  onError={() => setPosterFailed(true)}
                />
              ) : (
                <View style={[styles.roomPoster, styles.roomPosterFallback]}>
                  <Ionicons name="film-outline" size={22} color={colors.textFaint} />
                </View>
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.titleEyebrow}>
                {room.status === 'lobby' ? 'NOW IN THE LOBBY' : room.playback.kind === 'video' ? 'SYNCED DIRECT STREAM' : 'SYNCED EMBED PLAYER'}
              </Text>
              <Text style={styles.roomTitle} numberOfLines={2}>
                {room.title.title}
              </Text>
              <Text style={styles.roomMeta} numberOfLines={1}>
                {[titleMeta, `Hosted by ${room.hostName}`].filter(Boolean).join('  ·  ')}
              </Text>
            </View>
          </View>

          {actionError ? <Notice tone="error" message={actionError} style={{ marginTop: 14 }} /> : null}
          {pollWarning ? (
            <Notice tone="warning" message="Reconnecting to the watch party… playback controls may lag for a moment." style={{ marginTop: 10 }} />
          ) : null}

          {room.status === 'lobby' ? (
            <>
              <View style={styles.lobbyCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lobbyEyebrow}>{hostMode ? 'YOU’RE HOSTING' : 'GREEN ROOM'}</Text>
                  <Text style={styles.lobbyTitle}>
                    {hostMode
                      ? allReady
                        ? 'Everyone is ready.'
                        : 'Waiting for everyone to get ready.'
                      : me?.ready
                        ? 'You’re ready. Waiting for the host.'
                        : 'Get ready to watch.'}
                  </Text>
                  <Text style={styles.lobbyBody}>
                    {hostMode
                      ? allReady
                        ? 'Start the party when you’re ready. Playback is synced for everyone in the room.'
                        : 'Each guest needs to tap Ready before you can start. Share the room code so they can join.'
                      : me?.ready
                        ? 'The host can start the film once every guest has tapped Ready.'
                        : 'Tap Ready so the host knows you’re set. You can change your mind before the film starts.'}
                  </Text>
                </View>
                <View style={[styles.lobbyAction, !isWide && { marginTop: 14 }]}>
                  {hostMode ? (
                    <>
                      <Button
                        label="Start watch party"
                        icon="play"
                        onPress={() => sendAction('start')}
                        disabled={!allReady || actionBusy !== null}
                        loading={actionBusy === 'start'}
                        fullWidth
                      />
                      <Button
                        label="Cancel party"
                        icon="close-outline"
                        variant="ghost"
                        compact
                        onPress={() => sendAction('end')}
                        disabled={actionBusy !== null}
                        style={{ marginTop: 8 }}
                        fullWidth
                      />
                    </>
                  ) : (
                    <Button
                      label={me?.ready ? 'Cancel ready' : 'I’m ready'}
                      icon={me?.ready ? 'checkmark-circle' : 'checkmark-circle-outline'}
                      variant={me?.ready ? 'secondary' : 'primary'}
                      onPress={() => sendAction('ready', undefined, !me?.ready)}
                      loading={actionBusy === 'ready'}
                      disabled={actionBusy !== null}
                      fullWidth
                    />
                  )}
                </View>
              </View>

              <Text style={styles.sectionEyebrow}>
                IN THE ROOM · {room.members.length} OF {room.maxMembers}
              </Text>
              <View style={styles.memberList}>
                {members.map((member) => (
                  <View key={member.id} style={styles.memberRow}>
                    <View style={[styles.avatar, member.isHost && styles.avatarHost]}>
                      <Text style={[styles.avatarText, member.isHost && { color: colors.white }]}>
                        {initialOf(member.name)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {member.name}
                        {member.id === myId ? ' (you)' : ''}
                      </Text>
                      <Text style={styles.memberRole}>{member.isHost ? 'Host' : 'Viewer'}</Text>
                    </View>
                    <Pill
                      label={member.ready ? 'READY' : 'NOT READY'}
                      tone={member.ready ? 'success' : 'default'}
                      icon={member.ready ? 'checkmark-circle' : 'ellipse-outline'}
                    />
                  </View>
                ))}
              </View>
            </>
          ) : (
            <>
              <View style={styles.stage}>
                {room.playback.kind === 'video' && room.title.stream_url ? (
                  <>
                    <VideoPlayer ref={videoRef} source={room.title.stream_url} controls={false} />
                    {needsGesture && playing ? (
                      <Pressable style={styles.gestureOverlay} onPress={joinPlayback} accessibilityRole="button">
                        <Ionicons name="play-circle" size={58} color={colors.white} />
                        <Text style={styles.gestureTitle}>Tap to join playback</Text>
                        <Text style={styles.gestureSub}>
                          Your browser paused autoplay. One tap brings you back in sync with the room.
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : room.playback.kind === 'embed' ? (
                  embedUrl ? (
                    <EmbedPlayer url={embedUrl} reloadKey={room.playback.epoch} />
                  ) : (
                    <View style={styles.stageEmpty}>
                      {embedSettingsError ? (
                        <>
                          <Ionicons name="cloud-offline-outline" size={30} color={colors.textFaint} />
                          <Text style={styles.stageEmptyTitle}>Couldn’t load the embed player.</Text>
                          <Text style={styles.stageEmptyText}>{embedSettingsError}</Text>
                          <Button label="Try again" variant="secondary" compact onPress={loadEmbedSettings} style={{ marginTop: 12 }} />
                        </>
                      ) : !embedSettings ? (
                        <>
                          <ActivityIndicator color={colors.accent} />
                          <Text style={styles.stageEmptyText}>Preparing the embed player…</Text>
                        </>
                      ) : (
                        <>
                          <Ionicons name="extension-puzzle-outline" size={30} color={colors.textFaint} />
                          <Text style={styles.stageEmptyTitle}>Embed template not configured</Text>
                          <Text style={styles.stageEmptyText}>
                            {hostMode
                              ? 'Add a movie or TV embed template in host studio, then start a new room.'
                              : 'This title needs an embed template from the host before it can play in a room.'}
                          </Text>
                          {hostMode ? (
                            <Button
                              label="Open host studio"
                              variant="secondary"
                              compact
                              onPress={() => router.push('/profile')}
                              style={{ marginTop: 12 }}
                            />
                          ) : null}
                        </>
                      )}
                    </View>
                  )
                ) : (
                  <View style={styles.stageEmpty}>
                    <Ionicons name="videocam-off-outline" size={30} color={colors.textFaint} />
                    <Text style={styles.stageEmptyTitle}>No playable source for this room</Text>
                  </View>
                )}
              </View>

              {room.playback.kind === 'video' && room.title.stream_url ? (
                <View style={styles.progressWrap}>
                  <Pressable
                    onPress={handleSeekPress}
                    onLayout={(event) => setSeekWidth(event.nativeEvent.layout.width)}
                    disabled={!hostMode || durationMs <= 0 || actionBusy !== null}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Playback progress"
                    style={styles.progressHit}>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${progressPct}%` as any }]} />
                    </View>
                    {hostMode ? (
                      <View pointerEvents="none" style={[styles.progressThumb, { left: `${Math.min(99, progressPct)}%` as any }]} />
                    ) : null}
                  </Pressable>
                  <View style={styles.timesRow}>
                    <Text style={styles.timeText}>{formatTime(positionMs)}</Text>
                    <Text style={styles.timeText}>{durationMs > 0 ? formatTime(durationMs) : '--:--'}</Text>
                  </View>
                </View>
              ) : null}

              {hostMode ? (
                <View style={styles.hostControls}>
                  {room.playback.kind === 'video' && room.title.stream_url ? (
                    <>
                      <Button
                        compact
                        label={playing ? 'Pause' : 'Play'}
                        icon={playing ? 'pause' : 'play'}
                        onPress={() => (playing ? sendAction('pause', currentPosition()) : sendAction('resume', currentPosition()))}
                        loading={actionBusy === 'pause' || actionBusy === 'resume'}
                        disabled={actionBusy !== null && actionBusy !== 'pause' && actionBusy !== 'resume'}
                      />
                      <Button
                        compact
                        variant="secondary"
                        label="−10s"
                        icon="play-back"
                        onPress={() => sendAction('seek', Math.max(0, currentPosition() - 10000))}
                        disabled={actionBusy !== null}
                      />
                      <Button
                        compact
                        variant="secondary"
                        label="+10s"
                        icon="play-forward"
                        onPress={() => sendAction('seek', currentPosition() + 10000)}
                        disabled={actionBusy !== null}
                      />
                      <Button
                        compact
                        variant="secondary"
                        label="Resync"
                        icon="sync-outline"
                        onPress={() => sendAction('resync', currentPosition())}
                        loading={actionBusy === 'resync'}
                        disabled={actionBusy !== null && actionBusy !== 'resync'}
                      />
                    </>
                  ) : (
                    <Button
                      compact
                      label="Resync embed"
                      icon="sync-outline"
                      onPress={() => sendAction('resync')}
                      loading={actionBusy === 'resync'}
                      disabled={actionBusy !== null && actionBusy !== 'resync'}
                    />
                  )}
                  <Button
                    compact
                    variant="danger"
                    label="End party"
                    icon="stop-circle-outline"
                    onPress={() => sendAction('end')}
                    loading={actionBusy === 'end'}
                    disabled={actionBusy !== null && actionBusy !== 'end'}
                  />
                </View>
              ) : (
                <View style={styles.viewerNote}>
                  <Ionicons name="lock-closed-outline" size={14} color={colors.textFaint} />
                  <Text style={styles.viewerNoteText}>
                    {room.playback.kind === 'video'
                      ? 'The host controls play, pause and seek. You’ll stay in sync automatically.'
                      : 'Playback follows the host’s start and resync signals. If the embed stalls, ask the host to resync it.'}
                  </Text>
                </View>
              )}

              {room.playback.kind === 'embed' ? (
                <Text style={styles.embedFootnote}>
                  Generic embeds can’t be scrubbed from Freevie. The host can tap Resync embed to reload it for everyone at the same moment.
                </Text>
              ) : null}

              <Text style={styles.sectionEyebrow}>
                WATCHING NOW · {room.members.length} OF {room.maxMembers}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.liveMembers}>
                {members.map((member) => (
                  <View key={member.id} style={[styles.memberPill, member.id === myId && styles.memberPillMe]}>
                    <View style={[styles.avatarSmall, member.isHost && styles.avatarHost]}>
                      <Text style={[styles.avatarTextSmall, member.isHost && { color: colors.white }]}>
                        {initialOf(member.name)}
                      </Text>
                    </View>
                    <Text style={styles.memberPillText} numberOfLines={1}>
                      {member.name}
                      {member.isHost && member.name.toLowerCase() !== 'host' ? ' · host' : ''}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { alignItems: 'center' },
  inner: { width: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  centerText: { color: colors.textMuted, fontSize: 14, marginTop: 12 },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stateTitle: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  stateText: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8, maxWidth: 430 },
  namingScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingTop: 24 },
  namingCard: {
    width: '100%',
    maxWidth: 440,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: 22,
    alignItems: 'center',
  },
  namingEyebrow: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  namingTitle: { color: colors.text, fontFamily: displayFont, fontSize: 28, fontWeight: '700', textAlign: 'center', letterSpacing: -0.5 },
  namingBody: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8 },
  endedScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  endedCard: {
    width: '100%',
    maxWidth: 460,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: 24,
    alignItems: 'center',
  },
  endedEyebrow: { color: colors.textFaint, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 },
  endedTitle: { color: colors.text, fontFamily: displayFont, fontSize: 34, fontWeight: '700', letterSpacing: -0.6 },
  endedBody: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 10 },
  endedCode: { color: colors.textFaint, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 16, marginBottom: 18 },
  roomTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  roomTopLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  roomTopActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  codeLabel: { color: colors.textFaint, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginRight: 6 },
  codeText: { color: colors.text, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 14 },
  roomPosterWrap: { width: 54, borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surface },
  roomPoster: { width: 54, height: 81, backgroundColor: colors.surface },
  roomPosterFallback: { alignItems: 'center', justifyContent: 'center' },
  titleEyebrow: { color: colors.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 4 },
  roomTitle: { color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3, lineHeight: 25 },
  roomMeta: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  lobbyCard: {
    marginTop: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
  },
  lobbyEyebrow: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 5 },
  lobbyTitle: { color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.2 },
  lobbyBody: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 5, maxWidth: 620 },
  lobbyAction: { minWidth: 200, flexGrow: 0.8, maxWidth: 300 },
  sectionEyebrow: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginTop: 22, marginBottom: 9 },
  memberList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.bgRaised,
    overflow: 'hidden',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 11,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHost: { backgroundColor: colors.accentDark },
  avatarText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  memberName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  memberRole: { color: colors.textFaint, fontSize: 11, marginTop: 2 },
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000000',
    borderRadius: radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 16,
    position: 'relative',
  },
  stageEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: colors.surface },
  stageEmptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 9, textAlign: 'center' },
  stageEmptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: 'center', maxWidth: 420 },
  gestureOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    backgroundColor: 'rgba(0,0,0,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  gestureTitle: { color: colors.white, fontSize: 16, fontWeight: '800', marginTop: 8 },
  gestureSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12, textAlign: 'center', marginTop: 5, maxWidth: 320 },
  progressWrap: { marginTop: 13 },
  progressHit: { paddingVertical: 9, justifyContent: 'center' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  progressThumb: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: colors.white, marginLeft: -6, top: 5 },
  timesRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -2 },
  timeText: { color: colors.textFaint, fontSize: 11, fontVariant: ['tabular-nums'] },
  hostControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 },
  viewerNote: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 13 },
  viewerNoteText: { color: colors.textFaint, fontSize: 12, lineHeight: 18, marginLeft: 6, flex: 1 },
  embedFootnote: { color: colors.textFaint, fontSize: 12, lineHeight: 18, marginTop: 10 },
  liveMembers: { paddingBottom: 2, paddingRight: 8 },
  memberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingLeft: 4,
    paddingRight: 11,
    paddingVertical: 4,
    marginRight: 8,
    maxWidth: 190,
  },
  memberPillMe: { borderColor: colors.borderStrong, backgroundColor: colors.surfaceHigh },
  avatarSmall: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 7,
  },
  avatarTextSmall: { color: colors.text, fontSize: 11, fontWeight: '800' },
  memberPillText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});

