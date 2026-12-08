import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/colors';
import { Icon } from './icon';

/** 小さな灰色の見出し（やること・学んだこと・メモ・録音） */
export function LsHeading({ children }: { children: ReactNode }) {
  return <Text style={styles.h}>{children}</Text>;
}

/** 学んだことの中のトピック見出し。左にトピックの色の角丸の四角（下の行の縦線へつながる）。曲は灰色の細い音符の絵を付ける。
 * times＝左に時間の列の幅を空ける（at＝録音の中でこのトピックが始まる時間） */
export function TopicHeading({
  label,
  song,
  color,
  times,
  at,
  onPress,
}: {
  label: string;
  song?: boolean;
  color: string;
  times?: boolean;
  at?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.tk, pressed && { opacity: 0.6 }]}>
      {times && <Text style={styles.tkAt}>{at ?? ''}</Text>}
      <View style={styles.tkRail}>
        <View style={[styles.tkLine, { backgroundColor: color }]} />
        <View style={[styles.tkSq, { backgroundColor: color }]} />
      </View>
      <Text style={styles.tkText} numberOfLines={1}>
        {label}
      </Text>
      {song && (
        <View style={styles.tkNote}>
          <Icon name="note" size={13} color={C.muted} />
        </View>
      )}
    </Pressable>
  );
}

export function NoneYet() {
  return <Text style={styles.none}>まだありません</Text>;
}

/** 画面の下の、録音まわりのボタンを置く場所 */
export function Dock({ children, bottom }: { children: ReactNode; bottom: number }) {
  return <View style={[styles.dock, { paddingBottom: bottom }]}>{children}</View>;
}

const styles = StyleSheet.create({
  h: { marginTop: 26, marginHorizontal: 20, marginBottom: 6, color: C.muted, fontSize: 13, fontWeight: '700' },
  tk: { flexDirection: 'row', alignItems: 'stretch', gap: 0, paddingLeft: 8, paddingRight: 20, minHeight: 40 },
  tkAt: { width: 44, paddingTop: 12, textAlign: 'right', fontSize: 12, fontWeight: '700', color: C.muted, fontVariant: ['tabular-nums'] },
  tkRail: { width: 24, alignItems: 'center' },
  tkLine: { position: 'absolute', top: 14, bottom: 0, width: 3, borderRadius: 1.5 },
  tkSq: { marginTop: 12, width: 16, height: 16, borderRadius: 5 },
  tkNote: { paddingTop: 14 },
  tkText: { flexShrink: 1, paddingTop: 9, paddingRight: 6, fontSize: 16, fontWeight: '700', color: C.fg },
  none: { paddingVertical: 8, paddingHorizontal: 20, color: C.muted, fontSize: 14 },
  dock: { paddingTop: 14, paddingHorizontal: 16, backgroundColor: C.card },
});
