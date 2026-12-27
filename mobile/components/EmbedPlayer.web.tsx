import React from 'react';

import type { EmbedPlayerProps } from './playerTypes';

export default function EmbedPlayer({ url, reloadKey = 0 }: EmbedPlayerProps) {
  return React.createElement('iframe', {
    key: String(reloadKey),
    src: url,
    title: 'Video player',
    allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write',
    allowFullScreen: true,
    referrerPolicy: 'origin',
    style: {
      width: '100%',
      height: '100%',
      border: 0,
      display: 'block',
      backgroundColor: '#000000',
    },
  });
}
