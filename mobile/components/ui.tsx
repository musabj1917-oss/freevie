import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';

import { colors, radii, spacing } from '@/src/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
  fullWidth = false,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  fullWidth?: boolean;
  compact?: boolean;
}) {
  const isDisabled = disabled || loading;
  const foreground =
    variant === 'primary' || variant === 'danger'
      ? colors.white
      : variant === 'secondary'
        ? colors.text
        : colors.textMuted;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        fullWidth && styles.buttonFull,
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={compact ? 15 : 17} color={foreground} style={{ marginRight: 6 }} /> : null}
          <Text style={[styles.buttonLabel, compact && styles.buttonLabelCompact, { color: foreground }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

type TextFieldProps = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
};

export function TextField({
  label,
  hint,
  error,
  containerStyle,
  style,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          focused && styles.inputFocused,
          error ? styles.inputError : null,
          style,
        ]}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...rest}
      />
      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  active = false,
  onPress,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.75 }]}>
      {icon ? <Ionicons name={icon} size={14} color={active ? colors.text : colors.textMuted} style={{ marginRight: 5 }} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function Notice({
  message,
  tone = 'info',
  style,
}: {
  message: string;
  tone?: 'info' | 'error' | 'success' | 'warning';
  style?: StyleProp<ViewStyle>;
}) {
  const palette =
    tone === 'error'
      ? { bg: colors.dangerSoft, border: 'rgba(255,122,112,0.35)', color: colors.danger, icon: 'alert-circle' as IconName }
      : tone === 'success'
        ? { bg: colors.successSoft, border: 'rgba(69,214,155,0.35)', color: colors.success, icon: 'checkmark-circle' as IconName }
        : tone === 'warning'
          ? { bg: colors.warningSoft, border: 'rgba(245,184,75,0.35)', color: colors.warning, icon: 'warning' as IconName }
          : { bg: 'rgba(255,255,255,0.05)', border: colors.border, color: colors.textMuted, icon: 'information-circle' as IconName };
  return (
    <View style={[styles.notice, { backgroundColor: palette.bg, borderColor: palette.border }, style]}>
      <Ionicons name={palette.icon} size={16} color={palette.color} style={{ marginRight: 8, marginTop: 1 }} />
      <Text style={[styles.noticeText, { color: palette.color }]}>{message}</Text>
    </View>
  );
}

export function SectionHeading({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Pill({ label, icon, tone = 'default' }: { label: string; icon?: IconName; tone?: 'default' | 'accent' | 'success' | 'warning' }) {
  const palette =
    tone === 'accent'
      ? { bg: colors.accentSoft, color: colors.accent }
      : tone === 'success'
        ? { bg: colors.successSoft, color: colors.success }
        : tone === 'warning'
          ? { bg: colors.warningSoft, color: colors.warning }
          : { bg: 'rgba(255,255,255,0.07)', color: colors.textMuted };
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {icon ? <Ionicons name={icon} size={12} color={palette.color} style={{ marginRight: 4 }} /> : null}
      <Text style={[styles.pillText, { color: palette.color }]}>{label}</Text>
    </View>
  );
}

export function AppText({ style, ...props }: TextProps) {
  return <Text style={[{ color: colors.text }, style]} {...props} />;
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    height: 46,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  buttonCompact: {
    height: 36,
    paddingHorizontal: 14,
  },
  buttonPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  buttonSecondary: {
    backgroundColor: colors.surfaceHigh,
    borderColor: colors.borderStrong,
  },
  buttonGhost: {
    backgroundColor: 'transparent',
    borderColor: colors.border,
  },
  buttonDanger: {
    backgroundColor: 'rgba(200, 48, 28, 0.85)',
    borderColor: 'rgba(255, 122, 112, 0.45)',
  },
  buttonFull: { alignSelf: 'stretch' },
  buttonPressed: { opacity: 0.8 },
  buttonDisabled: { opacity: 0.5 },
  buttonLabel: { fontSize: 15, fontWeight: '700', letterSpacing: 0.1 },
  buttonLabelCompact: { fontSize: 13 },
  fieldWrap: { marginBottom: spacing.lg },
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 7,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    minHeight: 46,
  },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  inputFocused: { borderColor: colors.accent },
  inputError: { borderColor: colors.danger },
  fieldHint: { color: colors.textFaint, fontSize: 12, lineHeight: 17, marginTop: 6 },
  fieldError: { color: colors.danger, fontSize: 12, marginTop: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    height: 34,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: 8,
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: colors.bg },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
  sectionRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  sectionSubtitle: { color: colors.textMuted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xl },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
});
