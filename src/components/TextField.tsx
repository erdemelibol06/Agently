import React, { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
}

export function TextField({ label, hint, error, required, multiline, onFocus, onBlur, ...rest }: TextFieldProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? t.colors.danger : focused ? t.colors.primary : t.colors.borderStrong;

  return (
    <View style={{ gap: t.spacing.xs + 2 }}>
      <AppText variant="label" color="text">
        {label}
        {required ? <AppText variant="label" color="danger">{' *'}</AppText> : null}
      </AppText>
      <TextInput
        {...rest}
        multiline={multiline}
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={t.colors.textTertiary}
        selectionColor={t.colors.primary}
        keyboardAppearance={t.scheme}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          t.typography.body,
          styles.input,
          {
            color: t.colors.text,
            backgroundColor: t.colors.surface,
            borderColor,
            borderWidth: focused || error ? 1.5 : StyleSheet.hairlineWidth * 2,
            borderRadius: t.radius.md,
            minHeight: multiline ? 96 : t.sizes.inputHeight,
            paddingHorizontal: t.spacing.md + 2,
            paddingTop: multiline ? t.spacing.md : 0,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" color="textSecondary">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { width: '100%' },
});
