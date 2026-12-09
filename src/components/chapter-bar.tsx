import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { C } from '@/constants/colors';
import type { Segment } from '@/lib/chapters';

const KNOB = 14;
const TRACK = 24;
/** 学んだこと・しおりの目盛りの高さ。近い目盛りは1本にまとめる */
const TICK_H = 14;
const NEAR = 6;

// 録音の進み具合の帯。レッスン録音ならトピックごとの区間（チャプター）に分け、区間の下にトピック名を出す。
// 丸をつまんで（または帯を押して）動かすと、その位置へ飛ぶ。
// 動かしている間は丸だけを動かし、指を離したときに飛ぶ（動かすたびに飛ぶと音が細切れに鳴り、なめらかに動かないため）。
// レッスンページのプレーヤー（明るい地）と再生画面（暗い地）の両方で使う
export function ChapterBar({
  segs,
  dur,
  pos,
  label,
  marks = [],
  dark,
  colorOf,
  onSeek,
  onScrub,
}: {
  segs: Segment[];
  dur: number;
  pos: number;
  /** 区間の名前。渡さなければ名前の行を出さない（レッスン録音以外） */
  label?: (topicKey: string | null) => string;
  /** しおりの位置（秒）。帯の上に小さな印を打つ */
  marks?: number[];
  dark?: boolean;
  /** 区間をトピックの色で塗る（レッスンページ）。しおりは白い丸に、乗っている区間の色の縁 */
  colorOf?: (topicKey: string | null) => string;
  onSeek: (t: number) => void;
  /** 動かしている間の位置（離したら null）。時間の表示を一緒に動かすため */
  onScrub?: (t: number | null) => void;
}) {
  const [w, setW] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const at = (e: GestureResponderEvent) => (w > 0 && dur > 0 ? (Math.max(0, Math.min(w, e.nativeEvent.locationX)) / w) * dur : 0);
  const move = (e: GestureResponderEvent) => {
    const t = at(e);
    setDrag(t);
    onScrub?.(t);
  };
  const shown = drag ?? pos;
  const pct = dur > 0 ? Math.min(1, shown / dur) : 0;
  const t = dark ? darkTheme : lightTheme;
  return (
    <View>
      <View
        style={styles.track}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={move}
        onResponderMove={move}
        onResponderRelease={(e) => {
          onSeek(at(e));
          setDrag(null);
          onScrub?.(null);
        }}
        onResponderTerminate={() => {
          setDrag(null);
          onScrub?.(null);
        }}
        accessibilityLabel="再生する位置">
        <View style={styles.bar} pointerEvents="none">
          {segs.map((g, i) => {
            const played = Math.min(1, Math.max(0, (shown - g.from) / (g.to - g.from)));
            return (
              <View key={i} style={[styles.seg, { flex: (g.to - g.from) / dur, backgroundColor: t.rest }]}>
                {colorOf && <View style={[StyleSheet.absoluteFill, { backgroundColor: colorOf(g.topicKey), opacity: 0.3 }]} />}
                <View style={[styles.fill, { width: `${played * 100}%` }, colorOf && { backgroundColor: colorOf(g.topicKey) }]} />
              </View>
            );
          })}
        </View>
        {w > 0 &&
          marks.map((m, i) => {
            if (!colorOf) return <View key={i} pointerEvents="none" style={[styles.mark, { left: (m / dur) * w - 1, backgroundColor: t.mark }]} />;
            // 丸だと近い時間どうしが重なって二重丸に見えたので、帯をまたぐ縦の目盛りにする。前の目盛りに近すぎるものは描かない
            const x = (m / dur) * w;
            const prev = marks.slice(0, i).map((p) => (p / dur) * w);
            if (prev.some((px) => Math.abs(px - x) < NEAR)) return null;
            const g = segs.find((s) => m >= s.from && m < s.to) ?? segs[segs.length - 1];
            return <View key={i} pointerEvents="none" style={[styles.pin, { left: x - 1, backgroundColor: colorOf(g?.topicKey ?? null) }]} />;
          })}
        {w > 0 && <View pointerEvents="none" style={[styles.knob, { left: pct * w - KNOB / 2, borderColor: t.knobBorder }, drag != null && styles.knobOn]} />}
      </View>
      {label && (
        <View style={{ flexDirection: 'row' }} pointerEvents="none">
          {segs.map((g, i) => {
            const on = shown >= g.from && shown < g.to;
            return (
              <Text key={i} style={[styles.label, { flex: (g.to - g.from) / dur, color: on ? t.labelOn : t.label }]} numberOfLines={1}>
                {(g.to - g.from) / dur > 0.12 ? label(g.topicKey) : ''}
              </Text>
            );
          })}
        </View>
      )}
    </View>
  );
}

const lightTheme = { rest: '#dfe3ea', mark: '#b8bfca', knobBorder: '#fff', label: C.muted, labelOn: C.accentDark };
const darkTheme = { rest: '#48484a', mark: '#8e8e93', knobBorder: '#1c1c1e', label: '#8e8e93', labelOn: '#fff' };

const styles = StyleSheet.create({
  track: { height: TRACK, justifyContent: 'center' },
  bar: { flexDirection: 'row', gap: 2, height: 6 },
  seg: { borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: C.accent },
  mark: { position: 'absolute', top: TRACK / 2 - 7, width: 2, height: 4, borderRadius: 1 },
  pin: { position: 'absolute', top: (TRACK - TICK_H) / 2, width: 2, height: TICK_H, borderRadius: 1 },
  knob: { position: 'absolute', top: (TRACK - KNOB) / 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: C.accent, borderWidth: 2 },
  knobOn: { transform: [{ scale: 1.35 }] },
  label: { fontSize: 11, paddingRight: 4 },
});
