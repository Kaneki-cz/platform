import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { formatDuration } from '@/lib/exam';

import type { ExamStrings } from './strings';
import { styles } from './styles';

// Countdown turns red under this many seconds.
const LOW_TIME_SECONDS = 60;

export function Countdown({ t, seconds }: { t: ExamStrings; seconds: number }) {
  const low = seconds <= LOW_TIME_SECONDS;
  return (
    <View style={[styles.timerBar, low && styles.timerBarLow]} accessibilityLiveRegion={low ? 'polite' : 'none'}>
      <Ionicons name="timer-outline" size={15} color={low ? colors.danger : colors.primary} />
      <Text style={[styles.timerText, low && { color: colors.danger }]}>
        {t.timeLeft}: {formatDuration(seconds)}
      </Text>
    </View>
  );
}
