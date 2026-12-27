import React from 'react';
import { WebView } from 'react-native-webview';

import type { EmbedPlayerProps } from './playerTypes';

export default function EmbedPlayer({ url, reloadKey = 0 }: EmbedPlayerProps) {
  return (
    <WebView
      key={String(reloadKey)}
      source={{ uri: url }}
      style={{ flex: 1, backgroundColor: '#000000' }}
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
    />
  );
}
