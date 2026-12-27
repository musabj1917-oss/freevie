import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing } from '@/src/theme';

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <View style={styles.container}>
      <Ionicons name="film-outline" size={42} color={colors.textFaint} />
      <Text style={styles.title}>This scene isn’t in the reel.</Text>
      <Text style={styles.body}>The page or watch party you were looking for could not be found.</Text>
      <Pressable onPress={() => router.replace('/')} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
        <Text style={styles.buttonText}>Back to Freevie</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    padding: spacing.xl,
  },
  title: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  body: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 380,
  },
  button: {
    marginTop: spacing.xl,
    backgroundColor: colors.accent,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radii.pill,
  },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 14 },
});
