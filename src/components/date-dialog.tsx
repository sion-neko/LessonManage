import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/colors';
import { isHoliday } from '@/lib/holidays';
import { todayYmd } from '@/lib/date';
import { Dialog, DialogButtons, dialogStyles } from './dialog';
import { Icon } from './icon';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const p2 = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${p2(m + 1)}-${p2(d)}`;

// 日付を選ぶ小さな枠（画面の真ん中。iPhone のカレンダーの月の表示と同じ並び）。
// 今の日付に金色の丸、今日は金色の字。‹ › で月を移る
export function DateDialog({
  visible,
  title,
  value,
  onChoose,
  onClose,
}: {
  visible: boolean;
  title: string;
  /** YYYY-MM-DD */
  value: string;
  onChoose: (ymd: string) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(value);
  const [month, setMonth] = useState(() => monthOf(value));
  // 開き直したら、今の日付から
  const [was, setWas] = useState(visible);
  if (was !== visible) {
    setWas(visible);
    if (visible) {
      setPicked(value);
      setMonth(monthOf(value));
    }
  }

  const { y, m } = month;
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const today = todayYmd();
  const shift = (n: number) => {
    const d = new Date(y, m + n, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <Dialog visible={visible} onClose={onClose}>
      <View style={dialogStyles.body}>
        <Text style={dialogStyles.title}>{title}</Text>
        <View style={styles.head}>
          <Pressable onPress={() => shift(-1)} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel="前の月">
            <View style={{ transform: [{ scaleX: -1 }] }}>
              <Icon name="chevron" size={16} color={C.accent} />
            </View>
          </Pressable>
          <Text style={styles.month}>
            {y}年{m + 1}月
          </Text>
          <Pressable onPress={() => shift(1)} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel="次の月">
            <Icon name="chevron" size={16} color={C.accent} />
          </Pressable>
        </View>
        <View style={styles.row}>
          {WEEK.map((w, i) => (
            <Text key={w} style={[styles.week, i === 0 && { color: C.sunday }, i === 6 && { color: C.saturday }]}>
              {w}
            </Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={styles.row}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (d == null) return <View key={i} style={styles.cell} />;
              const v = ymd(y, m, d);
              const on = v === picked;
              const red = i === 0 || isHoliday(new Date(y, m, d));
              return (
                <Pressable
                  key={i}
                  onPress={() => setPicked(v)}
                  style={styles.cell}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${m + 1}月${d}日`}>
                  <View style={[styles.dayBox, on && styles.dayOn]}>
                    <Text
                      style={[
                        styles.day,
                        red && { color: C.sunday },
                        i === 6 && !red && { color: C.saturday },
                        v === today && { color: C.accentDark, fontWeight: '700' },
                        on && { color: '#fff', fontWeight: '700' },
                      ]}>
                      {d}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <DialogButtons
        buttons={[
          { label: 'やめる', onPress: onClose },
          {
            label: '変える',
            strong: true,
            disabled: picked === value,
            onPress: () => {
              onChoose(picked);
              onClose();
            },
          },
        ]}
      />
    </Dialog>
  );
}

function monthOf(v: string) {
  const [y, m] = v.split('-').map(Number);
  return { y, m: m - 1 };
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 4 },
  arrow: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  month: { fontSize: 16, fontWeight: '600', color: C.fg },
  row: { flexDirection: 'row' },
  week: { flex: 1, textAlign: 'center', fontSize: 11, color: C.muted, paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  dayBox: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: C.accent },
  day: { fontSize: 15, color: C.fg, fontVariant: ['tabular-nums'] },
});
