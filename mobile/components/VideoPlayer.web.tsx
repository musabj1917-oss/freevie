import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import type { VideoPlayerHandle, VideoPlayerProps } from './playerTypes';

const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(function VideoPlayer(
  { source, controls = true, autoPlay = false, muted = false, onError },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const autoPlayRef = useRef(autoPlay);
  const onErrorRef = useRef(onError);
  autoPlayRef.current = autoPlay;
  onErrorRef.current = onError;

  useImperativeHandle(
    ref,
    () => ({
      play: async () => {
        const video = videoRef.current;
        if (!video) return;
        await video.play();
      },
      pause: () => {
        videoRef.current?.pause();
      },
      seekToMs: (ms: number) => {
        const video = videoRef.current;
        if (!video) return;
        const seconds = Math.max(0, ms) / 1000;
        if (video.readyState >= 1) {
          try {
            video.currentTime = seconds;
          } catch {
            // Metadata may still be loading; the pending seek is applied on loadedmetadata.
          }
        } else {
          pendingSeek.current = seconds;
        }
      },
      getCurrentTimeMs: () => (videoRef.current?.currentTime || 0) * 1000,
      getDurationMs: () => {
        const duration = videoRef.current?.duration;
        return Number.isFinite(duration) ? Number(duration) * 1000 : 0;
      },
    }),
    []
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const applyPendingSeek = () => {
      if (pendingSeek.current !== null) {
        try {
          video.currentTime = pendingSeek.current;
        } catch {
          // Ignore seek errors before the media is seekable.
        }
        pendingSeek.current = null;
      }
    };
    const handleLoaded = () => {
      applyPendingSeek();
      if (autoPlayRef.current) video.play().catch(() => undefined);
    };
    const handleError = () => onErrorRef.current?.('This video could not be loaded.');
    video.addEventListener('loadedmetadata', handleLoaded);
    video.addEventListener('error', handleError);
    if (video.readyState >= 1) handleLoaded();
    return () => {
      video.removeEventListener('loadedmetadata', handleLoaded);
      video.removeEventListener('error', handleError);
    };
  }, [source]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.muted = muted;
  }, [muted]);

  return React.createElement('video', {
    ref: videoRef,
    src: source,
    controls,
    playsInline: true,
    preload: 'metadata',
    muted,
    controlsList: 'nodownload',
    disablePictureInPicture: false,
    style: {
      width: '100%',
      height: '100%',
      display: 'block',
      backgroundColor: '#000000',
      objectFit: 'contain',
    },
  });
});

export default VideoPlayer;
