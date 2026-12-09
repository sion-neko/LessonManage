import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { C } from '@/constants/colors';
import type { Segment } from '@/lib/chapters';

const TICK = 2;
/** これより近い目盛りは1本にまとめる（px） */
const NEAR = 6;

// レッスン録音を1本の線で見せる（ホームの「学んだこと」の頭）。見せるだけで、押しても動かない。
// 線はチャプター（トピック）ごとの色、学んだこと・しおりの時間は線をまたぐ短い縦の目盛り（乗っている区間と同じ色）。
// 丸だと近い時間どうしが重なって二重丸に見えたので、目盛りにして、近いものは1本にまとめる。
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
        ticks(pins, dur, w).map((x, i) => (
          <View key={i} style={[styles.tick, { left: x - TICK / 2, backgroundColor: colorOf(segAt((x / w) * dur)?.topicKey ?? null) }]} />
        ))}
      {w > 0 && dur > 0 && pos != null && <View style={[styles.head, { left: Math.min(w - 2, (pos / dur) * w) }]} />}
    </View>
  );
}

/** 目盛りの x 座標。近いものは1本にまとめる */
function ticks(pins: number[], dur: number, w: number): number[] {
  const xs = pins.map((at) => Math.min(w - TICK / 2, Math.max(TICK / 2, (at / dur) * w))).sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of xs) if (!out.length || x - out[out.length - 1] >= NEAR) out.push(x);
  return out;
}

const styles = StyleSheet.create({
  track: { height: 20, justifyContent: 'center' },
  bar: { flexDirection: 'row', gap: 2, height: 4 },
  seg: { height: 4, borderRadius: 2 },
  tick: { position: 'absolute', top: 4, width: TICK, height: 12, borderRadius: 1 },
  head: { position: 'absolute', top: 0, width: 2, height: 20, borderRadius: 1, backgroundColor: C.accent },
});
