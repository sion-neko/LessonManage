import { useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Lesson, Song } from '@/data/types';
import { deleteRecordingFiles } from '@/lib/audio-files';
import { fmtDateLong } from '@/lib/date';
import { useLoadedState } from '@/state/app-state';
import { usePlayer } from '@/state/player';
import { useRecorder } from '@/state/recorder';
import { Sheet } from './sheet';

type Ask = { title: string; note: string; run: () => Promise<void> };

// レッスン・曲を消すときの確認シート。ページの•••と、一覧のスワイプで同じものを使う。
// 使う画面で const del = useDeleter(); を呼び、del.lesson(l) などで確認を出して、{del.sheet} を画面に置く。
// leave：消したあとに前の画面へ戻る（そのページから消したとき）。戻るのも消すのも、シートが閉じきってから
export function useDeleter() {
  const { data, act } = useLoadedState();
  const player = usePlayer();
  const rec = useRecorder();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [open, setOpen] = useState(false);
  const confirmed = useRef(false);

  const show = (a: Ask) => {
    confirmed.current = false;
    setAsk(a);
    setOpen(true);
  };
  const busy = (hit: boolean) => {
    if (!hit) return false;
    Alert.alert('録音中です', '録音を止めてから消してください');
    return true;
  };
  // 消す録音を流していたら、先に閉じる
  const closePlayerIf = (recIds: string[]) => {
    if (player.recId && recIds.includes(player.recId)) player.close();
  };

  const lesson = (l: Lesson, opts?: { leave?: () => void }) => {
    if (busy(rec.target?.lessonId === l.id)) return;
    const recs = data.recordings.filter((r) => r.lessonId === l.id);
    const keep = recs.filter((r) => r.kind === 'practice' && r.songId).length;
    show({
      title: `${fmtDateLong(l.date)}のレッスンを削除`,
      note:
        '元に戻せません。やること・学んだこと・個人練のメモ・レッスンの録音も一緒に消えます。' +
        (keep > 0 ? '曲を選んだ個人練の録音は、曲の録音として残ります。' : ''),
      run: async () => {
        closePlayerIf(recs.map((r) => r.id));
        opts?.leave?.();
        const files = await act((db) => repo.deleteLesson(db, l.id));
        deleteRecordingFiles(files);
      },
    });
  };

  const song = (s: Song, opts?: { leave?: () => void }) => {
    if (busy(rec.target?.songId === s.id)) return;
    const recs = data.recordings.filter((r) => r.songId === s.id);
    const used = data.lessons.some((l) => l.topics.some((t) => t.kind === 'song' && t.songId === s.id));
    show({
      title: `「${s.title}」を削除`,
      note:
        '元に戻せません。この曲のメモと、曲だけの録音も一緒に消えます。' +
        (used ? 'レッスンで書いた学んだことは「トピックなし」に移して残します。' : '') +
        (recs.some((r) => r.kind === 'practice') ? '個人練の録音は「曲なし」として残ります。' : ''),
      run: async () => {
        closePlayerIf(recs.filter((r) => r.kind === 'song').map((r) => r.id));
        opts?.leave?.();
        const files = await act((db) => repo.deleteSong(db, s.id));
        deleteRecordingFiles(files);
      },
    });
  };

  const sheet = (
    <Sheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => {
        const a = ask;
        setAsk(null);
        if (confirmed.current && a) a.run();
        confirmed.current = false;
      }}>
      <Text style={styles.title}>{ask?.title}</Text>
      <Text style={styles.note}>{ask?.note}</Text>
      <Pressable
        onPress={() => {
          confirmed.current = true;
          setOpen(false);
        }}
        style={styles.danger}
        accessibilityRole="button">
        <Text style={styles.dangerText}>削除</Text>
      </Pressable>
      <Pressable onPress={() => setOpen(false)} style={styles.cancel} accessibilityRole="button">
        <Text style={styles.cancelText}>やめる</Text>
      </Pressable>
    </Sheet>
  );

  return { lesson, song, sheet };
}

// 一覧の行：左へスワイプすると右に赤い「削除」が出る（iPhone のメモ・メールと同じ）。押すと確認シート
export function SwipeDelete({ onDelete, children }: { onDelete: () => void; children: ReactNode }) {
  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      childrenContainerStyle={{ backgroundColor: C.card }}
      renderRightActions={(_p, _t, methods) => (
        <Pressable
          onPress={() => {
            methods.close();
            onDelete();
          }}
          style={styles.swipeBtn}
          accessibilityRole="button"
          accessibilityLabel="削除">
          <Text style={styles.swipeText}>削除</Text>
        </Pressable>
      )}>
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '700', color: C.fg },
  note: { marginTop: 6, marginBottom: 8, fontSize: 14, lineHeight: 21, color: C.muted },
  danger: { marginTop: 8, height: 54, borderRadius: 14, backgroundColor: C.rec, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontSize: 16, color: C.accentDark },
  swipeBtn: { width: 84, backgroundColor: C.rec, alignItems: 'center', justifyContent: 'center' },
  swipeText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
