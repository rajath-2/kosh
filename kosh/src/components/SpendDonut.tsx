import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKoshTheme } from '@/theme/theme';
import { typography } from '@/theme/tokens';
import { formatINR } from '@/format/currency';
import type { DonutSlice } from '@/totals/donut';

const SIZE = 180, STROKE = 12, R = (SIZE - STROKE) / 2, C = 2 * Math.PI * R;
const HALF_FLIP_MS = 170;

/**
 * Month spend by category. With `balance` (paise, all accounts) it is a card you can flip: tap turns it over to the
 * total balance, whose ring shows how much of this month's peak balance (`balancePeak`) is left.
 */
export function SpendDonut({ slices, totalSpent, remaining, balance, balancePeak }: {
  slices: DonutSlice[]; totalSpent: number; remaining: number | null; balance?: number; balancePeak?: number;
}) {
  const c = useKoshTheme();
  const colors = [c.chart1, c.chart2, c.chart3, c.chart4, c.chart5, c.chartOther];
  const [showBalance, setShowBalance] = useState(false);
  const flippable = balance !== undefined;
  const short = (p: number) => formatINR(p).replace(/\.00$/, '');

  // Turn edge-on, swap faces at 90°, come back from the other side: reads as a card flip.
  const angle = useSharedValue(0);
  const turned = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${angle.value}deg` }] }));
  const flip = () => {
    const swap = () => setShowBalance(b => !b);
    angle.value = withTiming(90, { duration: HALF_FLIP_MS, easing: Easing.in(Easing.quad) }, done => {
      if (!done) return;
      runOnJS(swap)();
      angle.value = -90;
      angle.value = withTiming(0, { duration: HALF_FLIP_MS, easing: Easing.out(Easing.quad) });
    });
  };

  // Back face: one arc, today's balance as a share of the month's high (full when today is the high).
  const ofPeak = balance !== undefined && balancePeak && balancePeak > 0 ? Math.min(1, Math.max(0, balance / balancePeak)) : 0;
  const ring: DonutSlice[] = showBalance
    ? (ofPeak > 0 ? [{ key: 'balance-of-peak', label: 'Balance', amount: balance!, pct: ofPeak, colorIndex: -1 }] : [])
    : slices;
  let offset = 0;
  const face = showBalance
    ? { amount: short(balance!), label: 'BALANCE', color: balance! < 0 ? c.error : c.onSurface, hint: "Shows this month's spending" }
    : { amount: short(totalSpent), label: 'SPENT', color: c.onSurface, hint: 'Shows your total balance' };

  const centre = (
    <>
      <Text style={[typography.labelMonetary, { color: face.color }]}>{face.amount}</Text>
      <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>{face.label}{flippable ? ' ⇄' : ''}</Text>
      {showBalance && balancePeak !== undefined && (
        <Text style={[typography.labelCaps, { color: c.onSurfaceVariant }]}>PEAK {short(balancePeak)}</Text>
      )}
      {!showBalance && remaining !== null && (
        <Text style={[typography.labelCaps, { color: remaining < 0 ? c.error : c.credit }]}>
          {remaining < 0 ? `${short(-remaining)} over` : `${short(remaining)} left`}
        </Text>
      )}
    </>
  );

  return (
    <Animated.View style={[{ width: SIZE, height: SIZE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }, turned]}>
      <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={c.surfaceContainerHighest} strokeWidth={STROKE} fill="none" />
        {ring.map(s => {
          const len = s.pct * C;
          const dash = Math.max(0.01, len - STROKE); // round caps add STROKE/2 at each end
          const el = (
            <Circle key={s.key} testID={s.colorIndex < 0 ? s.key : `slice-${s.key}`} cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={s.colorIndex < 0 ? c.credit : colors[s.colorIndex]} strokeWidth={STROKE} fill="none" strokeLinecap="round"
              strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-(offset + (len - dash) / 2)} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />
          );
          offset += len;
          return el;
        })}
      </Svg>
      {flippable ? (
        <Pressable onPress={flip} hitSlop={24} style={{ alignItems: 'center' }} accessibilityRole="button"
          accessibilityLabel={`${face.label === 'SPENT' ? 'Spent' : 'Total balance'} ${face.amount}`} accessibilityHint={face.hint}>
          {centre}
        </Pressable>
      ) : centre}
    </Animated.View>
  );
}
