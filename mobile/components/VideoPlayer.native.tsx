import { useVideoPlayer, VideoView } from 'expo-video';
import React, { forwardRef, useEffect, useImperativeHandle } from 'react';
import { StyleSheet } from 'react-native';

import type { VideoPlayerHandle, VideoPlayerProps } from './playerTypes';

const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(function VideoPlayer(
  { source, controls = true, autoPlay = false },
  ref
) {
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = false;
    if (autoPlay) instance.play();
  });

  useEffect(() => {
    if (autoPlay) player.play();
  }, [autoPlay, player]);

  useImperativeHandle(
    ref,
    () => ({
      play: async () => {
        player.play();
      },
      pause: () => {
        player.pause();
      },
      seekToMs: (ms: number) => {
        player.currentTime = Math.max(0, ms) / 1000;
      },
      getCurrentTimeMs: () => (player.currentTime || 0) * 1000,
      getDurationMs: () => (Number.isFinite(player.duration) ? player.duration : 0) * 1000,
    }),
    [player]
  );

  return (
    <VideoView
      player={player}
      style={styles.video}
      nativeControls={controls}
      contentFit="contain"
      fullscreenOptions={{ enable: true }}
      allowsPictureInPicture
    />
  );
});

const styles = StyleSheet.create({
  video: { flex: 1, backgroundColor: '#000000' },
});

export default VideoPlayer;
