import { View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { KoshChip } from '@/components/KoshChip';
import { dayLabel } from '@/format/dayGroups';
import { spacing } from '@/theme/tokens';

const DAY_MS = 24 * 60 * 60 * 1000;

/** `day`'s date with `time`'s clock time, never later than now. */
export function onDay(day: Date, time: Date): Date {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds());
  return new Date(Math.min(d.getTime(), Date.now()));
}

/** Today / Yesterday / any earlier day from Android's calendar. Changing the day keeps the time. */
export function DateChips({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const label = dayLabel(value);
  const other = label !== 'Today' && label !== 'Yesterday';
  const pick = () => DateTimePickerAndroid.open({ value, mode: 'date', maximumDate: new Date(), onChange: (e, d) => { if (e.type === 'set' && d) onChange(onDay(d, value)); } });
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.stackGapSm }}>
      <KoshChip label="Today" selected={label === 'Today'} onPress={() => onChange(onDay(new Date(), value))} accessibilityRole="radio" />
      <KoshChip label="Yesterday" selected={label === 'Yesterday'} onPress={() => onChange(onDay(new Date(Date.now() - DAY_MS), value))} accessibilityRole="radio" />
      <KoshChip label={other ? label : 'Pick a date'} selected={other} onPress={pick} accessibilityRole="radio" />
    </View>
  );
}
