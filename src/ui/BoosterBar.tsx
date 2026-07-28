import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PowerUp } from '../game/types';
import { useBoosterStore } from '../state/boosterStore';
import { BOOSTER_KINDS } from '../state/boosterLogic';
import { boosterMeta } from './boosterMeta';

interface BoosterBarProps {
  /** The booster currently aimed, if any. */
  armed: PowerUp | null;
  /** Pick a booster to aim, or cancel if it is already armed. */
  onArm: (power: PowerUp) => void;
}

/**
 * The row of usable boosters beneath the board.
 *
 * A booster with no stock is dimmed and inert, so a child sees what they have
 * without a separate "locked" screen. Tapping an armed booster again cancels
 * it, which is the most discoverable way to back out.
 */
export function BoosterBar({ armed, onArm }: BoosterBarProps) {
  // Re-render when stock changes.
  const inventory = useBoosterStore((state) => state.inventory);
  const available = useBoosterStore((state) => state.available);
  void inventory;

  return (
    <View style={styles.row}>
      {BOOSTER_KINDS.map((power) => {
        const meta = boosterMeta(power);
        if (!meta) return null;
        const count = available(power);
        const usable = count > 0;
        const isArmed = armed === power;

        return (
          <Pressable
            key={power}
            disabled={!usable}
            onPress={() => onArm(power)}
            accessibilityRole="button"
            accessibilityLabel={`${meta.name}, ${count} tersedia`}
            style={({ pressed }) => [
              styles.item,
              isArmed && styles.itemArmed,
              !usable && styles.itemLocked,
              pressed && usable && styles.itemPressed,
            ]}
          >
            <Text style={styles.icon}>{meta.icon}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{count > 99 ? '99' : count}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    marginTop: 10,
  },
  item: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: '#3D549B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemArmed: {
    backgroundColor: '#4E68BE',
    borderWidth: 3,
    borderColor: '#FFD23D',
  },
  itemLocked: { backgroundColor: '#243156', opacity: 0.5 },
  itemPressed: { transform: [{ scale: 0.94 }] },
  icon: { fontSize: 28 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FF5A7A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
