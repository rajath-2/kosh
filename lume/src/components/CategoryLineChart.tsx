import { fonts } from '@/theme/tokens';
import { View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { useLumeTheme } from '@/theme/theme';
import { formatINRCompact } from '@/format/currency';
import { linePoints, smoothPath, yMax } from '@/trends/chartGeometry';
import { monthLabel } from './MonthlyBarChart';

const W = 320, H = 120, LEFT = 44, BOTTOM = 20;

/** One 2px smoothed line per series on a shared y scale; no fill. */
export function CategoryLineChart({ months, series }: { months: string[]; series: { id: string; values: number[]; color: string }[] }) {
  const c = useLumeTheme();
  const paths = linePoints(series.map(s => s.values), W - LEFT, H);
  return (
    <View accessibilityLabel="Category spending line chart">
      <Svg width="100%" height={H + BOTTOM} viewBox={`0 0 ${W} ${H + BOTTOM}`}>
        <SvgText x={0} y={10} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>{formatINRCompact(yMax(series.map(s => s.values)))}</SvgText>
        <SvgText x={0} y={H} fontSize={10} fontFamily={fonts.monetary} fill={c.onSurfaceVariant}>₹0</SvgText>
        {paths.map((pts, i) => (
          <Path key={series[i].id} d={smoothPath(pts.map(p => ({ x: p.x + LEFT, y: p.y })))} stroke={series[i].color} strokeWidth={2} fill="none" strokeLinecap="round" />
        ))}
        {months.map((m, i) => (
          <SvgText key={m} x={LEFT + (months.length > 1 ? (i / (months.length - 1)) * (W - LEFT) : (W - LEFT) / 2)} y={H + 14} fontSize={10} fontFamily={fonts.ui}
            textAnchor={months.length > 1 && i === 0 ? 'start' : months.length > 1 && i === months.length - 1 ? 'end' : 'middle'} fill={c.onSurfaceVariant}>{monthLabel(m)}</SvgText>
        ))}
      </Svg>
    </View>
  );
}
