import { fonts } from '@/theme/tokens';
import { Pressable, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { useKoshTheme } from '@/theme/theme';
import { formatINRCompact } from '@/format/currency';
import { barRects, yMax } from '@/trends/chartGeometry';

const W = 320, H = 140, LEFT = 44, BOTTOM = 20;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (key: string) => MON[Number(key.slice(5)) - 1];

/** With `onSelect`, each month's column is a button and bars other than `selected` are dimmed. */
export function MonthlyBarChart({ months, values, color, selected, onSelect }: {
  months: string[]; values: number[]; color: string; selected?: string; onSelect?: (month: string) => void;
}) {
  const c = useKoshTheme();
  const bars = barRects(values, W - LEFT, H);
  return (
    <View accessibilityLabel="Monthly spending bar chart">
      <Svg width="100%" height={H + BOTTOM} viewBox={`0 0 ${W} ${H + BOTTOM}`}>
        <SvgText x={0} y={10} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>{formatINRCompact(yMax([values]))}</SvgText>
        <SvgText x={0} y={H} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>₹0</SvgText>
        {bars.map((b, i) => [
          <Rect key={`r${i}`} x={LEFT + b.x} y={b.y} width={b.w} height={b.h} rx={4} fill={color} opacity={onSelect && months[i] !== selected ? 0.35 : 1} />,
          <SvgText key={`t${i}`} x={LEFT + b.x + b.w / 2} y={H + 14} fontSize={10} fontFamily={fonts.ui} textAnchor="middle" fill={c.onSurfaceVariant}>{monthLabel(months[i])}</SvgText>,
        ])}
      </Svg>
      {onSelect && bars.map((b, i) => (
        // Hit areas over each full column (bar + label), so short or empty months are still easy to tap.
        <Pressable key={months[i]} onPress={() => onSelect(months[i])} accessibilityRole="button" accessibilityState={{ selected: months[i] === selected }}
          accessibilityLabel={`${monthLabel(months[i])}, ${formatINRCompact(values[i])}`}
          style={{ position: 'absolute', top: 0, bottom: 0, left: `${((LEFT + b.x - 6) / W) * 100}%`, width: `${((b.w + 12) / W) * 100}%` }} />
      ))}
    </View>
  );
}
