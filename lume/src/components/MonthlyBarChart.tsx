import { fonts } from '@/theme/tokens';
import { View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { useLumeTheme } from '@/theme/theme';
import { formatINRCompact } from '@/format/currency';
import { barRects, yMax } from '@/trends/chartGeometry';

const W = 320, H = 140, LEFT = 44, BOTTOM = 20;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (key: string) => MON[Number(key.slice(5)) - 1];

export function MonthlyBarChart({ months, values, color }: { months: string[]; values: number[]; color: string }) {
  const c = useLumeTheme();
  const bars = barRects(values, W - LEFT, H);
  return (
    <View accessibilityLabel="Monthly spending bar chart">
      <Svg width="100%" height={H + BOTTOM} viewBox={`0 0 ${W} ${H + BOTTOM}`}>
        <SvgText x={0} y={10} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>{formatINRCompact(yMax([values]))}</SvgText>
        <SvgText x={0} y={H} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>₹0</SvgText>
        {bars.map((b, i) => [
          <Rect key={`r${i}`} x={LEFT + b.x} y={b.y} width={b.w} height={b.h} rx={4} fill={color} />,
          <SvgText key={`t${i}`} x={LEFT + b.x + b.w / 2} y={H + 14} fontSize={10} fontFamily={fonts.ui} textAnchor="middle" fill={c.onSurfaceVariant}>{monthLabel(months[i])}</SvgText>,
        ])}
      </Svg>
    </View>
  );
}
