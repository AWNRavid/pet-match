import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MAX_LIVES, useLivesStore } from '../state/livesStore';

/** Formats a millisecond duration as m:ss for the regeneration countdown. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

interface LivesBarProps {
  /** Compact form for the in-game HUD. */
  compact?: boolean;
}

/**
 * Shows remaining lives and, when some are missing, how long until the next.
 *
 * Ticks once a second only while a life is actually regenerating, so a full
 * bar costs nothing.
 */
export function LivesBar({ compact = false }: LivesBarProps) {
  const lives = useLivesStore((state) => state.lives);
  const nextLifeAt = useLivesStore((state) => state.nextLifeAt);
  const refresh = useLivesStore((state) => state.refresh);
  const livesRemaining = useLivesStore((state) => state.livesRemaining());
  const unlimited = livesRemaining === Number.POSITIVE_INFINITY;

  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (unlimited || nextLifeAt === null) {
      setRemaining(null);
      return;
    }

    const tick = () => {
      const ms = nextLifeAt - Date.now();
      if (ms <= 0) {
        // The window elapsed while the screen was open — award it now.
        refresh();
        setRemaining(null);
      } else {
        setRemaining(ms);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [nextLifeAt, unlimited, refresh]);

  if (unlimited) {
    return (
      <View style={[styles.row, compact && styles.rowCompact]}>
        <Text style={compact ? styles.heartCompact : styles.heart}>♥</Text>
        <Text style={compact ? styles.infinityCompact : styles.infinity}>∞</Text>
      </View>
    );
  }

  return (
    <View style={compact ? styles.compactWrap : styles.wrap}>
      <View style={[styles.row, compact && styles.rowCompact]}>
        {Array.from({ length: MAX_LIVES }, (_, index) => (
          <Text
            key={index}
            style={[
              compact ? styles.heartCompact : styles.heart,
              index >= lives && styles.heartEmpty,
            ]}
          >
            ♥
          </Text>
        ))}
      </View>
      {remaining !== null ? (
        <Text style={compact ? styles.timerCompact : styles.timer}>
          {formatCountdown(remaining)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  compactWrap: { alignItems: 'center' },
  row: { flexDirection: 'row', gap: 4 },
  rowCompact: { gap: 2 },
  heart: { color: '#FF5A7A', fontSize: 24 },
  heartCompact: { color: '#FF5A7A', fontSize: 15 },
  heartEmpty: { color: '#4A5B8F' },
  infinity: { color: '#FF5A7A', fontSize: 26, fontWeight: '900', marginLeft: 4 },
  infinityCompact: { color: '#FF5A7A', fontSize: 17, fontWeight: '900', marginLeft: 3 },
  timer: { color: '#8FA6DD', fontSize: 13, marginTop: 2 },
  timerCompact: { color: '#8FA6DD', fontSize: 11 },
});
