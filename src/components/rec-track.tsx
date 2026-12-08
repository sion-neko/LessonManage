import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { C } from '@/constants/colors';
import type { Segment } from '@/lib/chapters';

const PIN = 13;

// レッスン録音を1本の線で見せる（ホームの「学んだこと」の頭）。見せるだけで、押しても動かない。
// 線はチャプター（トピック）ごとの色、しおりの点は白い丸に、乗っている区間と同じ色の縁（色同士をぶつけない。design/prototypes/look-5-navy.html）。
// pos を渡すと、いま流れている位置に紺の縦線
export function RecTrack({
  segs,
  dur,
  colorOf,
  pins,
  pos,
}: {
  segs: Segment[];
  dur: number;
  colorOf: (topicKey: string | null) => string;
  pins: number[];
  pos?: number | null;
}) {
  const [w, setW] = useState(0);
  const segAt = (t: number) => segs.find((g) => t >= g.from && t < g.to) ?? segs[segs.length - 1];
  return (
    <View style={styles.track} onLayout={(e) => setW(e.nativeEvent.layout.width)} pointerEvents="none">
      <View style={styles.bar}>
        {segs.map((g, i) => (
          <View key={i} style={[styles.seg, { flex: Math.max(0.0001, (g.to - g.from) / dur), backgroundColor: colorOf(g.topicKey) }]} />
        ))}
      </View>
      {w > 0 &&
        dur > 0 &&
        pins.map((at, i) => (
          <View
            key={i}
            style={[styles.pin, { left: Math.min(w - PIN, Math.max(0, (at / dur) * w - PIN / 2)), borderColor: colorOf(segAt(at)?.topicKey ?? null) }]}
          />
        ))}
      {w > 0 && dur > 0 && pos != null && <View style={[styles.head, { left: Math.min(w - 2, (pos / dur) * w) }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 20, justifyContent: 'center' },
  bar: { flexDirection: 'row', gap: 2, height: 4 },
  seg: { height: 4, borderRadius: 2 },
  pin: { position: 'absolute', top: (20 - PIN) / 2, width: PIN, height: PIN, borderRadius: PIN / 2, backgroundColor: '#fff', borderWidth: 3 },
  head: { position: 'absolute', top: 0, width: 2, height: 20, borderRadius: 1, backgroundColor: C.accent },
});
