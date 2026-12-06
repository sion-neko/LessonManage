import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Song } from '@/data/types';
import { useLoadedState } from '@/state/app-state';
import { useRecorder } from '@/state/recorder';
import { Dialog, DialogButtons, dialogStyles } from './dialog';

type Merge = { into: { id: string; title: string }; lessons: number; recordings: number; memos: number };

// 曲名を変える（docs/requirements.md「曲ページ」）。打ち間違えた曲名を直すため。
// 同じフォルダに同じ名前の曲があれば保存せず「1つにまとめますか？」と聞く。まとめると、すでにある曲のページを開く
export function RenameSongDialog({ song, visible, onClose }: { song: Song; visible: boolean; onClose: () => void }) {
  const db = useSQLiteContext();
  const { act } = useLoadedState();
  const rec = useRecorder();
  const [title, setTitle] = useState(song.title);
  const [merge, setMerge] = useState<Merge | null>(null);
  const pending = useRef<string | null>(null);
  const [was, setWas] = useState(false);
  if (was !== visible) {
    setWas(visible);
    if (visible) {
      setTitle(song.title);
      setMerge(null);
    }
  }

  const save = async () => {
    const t = title.trim();
    if (!t) return;
    if (t === song.title) return onClose();
    const same = await repo.findSameSong(db, song.folderId, t, song.id);
    if (!same) {
      await act((db) => repo.renameSong(db, song.id, t));
      return onClose();
    }
    setMerge({ into: same, ...(await repo.songContents(db, song.id)) });
  };
  // まとめるのは枠が消えてから。先にすでにある曲のページへ置き換え、それからまとめる（この曲のページが「見つかりません」になるのを見せないため）
  const doMerge = () => {
    if (!merge || rec.target?.songId === song.id) return;
    pending.current = merge.into.id;
    onClose();
  };

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      closeOnBackdrop={false}
      onClosed={() => {
        const into = pending.current;
        pending.current = null;
        if (!into) return;
        router.replace({ pathname: '/song/[id]', params: { id: into } });
        act((db) => repo.mergeSong(db, song.id, into));
      }}>
      {merge ? (
        <>
          <View style={dialogStyles.body}>
            <Text style={dialogStyles.title}>すでに「{merge.into.title}」があります。1つにまとめますか？</Text>
            <Text style={styles.msg}>
              {[merge.lessons > 0 && `扱ったレッスン${merge.lessons}件`, merge.recordings > 0 && `録音${merge.recordings}件`, merge.memos > 0 && `メモ${merge.memos}件`]
                .filter(Boolean)
                .join('、') || 'この曲'}
              を「{merge.into.title}」へ移し、「{song.title}」は消します。元に戻せません。
            </Text>
            {rec.target?.songId === song.id && <Text style={[styles.msg, { color: C.rec }]}>この曲を録音中です。録音を止めてからまとめてください。</Text>}
          </View>
          <DialogButtons
            buttons={[
              { label: 'やめる', onPress: onClose },
              { label: 'まとめる', strong: true, disabled: rec.target?.songId === song.id, onPress: doMerge },
            ]}
          />
        </>
      ) : (
        <>
          <View style={dialogStyles.body}>
            <Text style={dialogStyles.title}>曲名を変える</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="曲名"
              placeholderTextColor={C.muted}
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              onSubmitEditing={save}
              style={styles.input}
              accessibilityLabel="曲名"
            />
          </View>
          <DialogButtons
            buttons={[
              { label: 'やめる', onPress: onClose },
              { label: '保存', strong: true, disabled: !title.trim(), onPress: save },
            ]}
          />
        </>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  msg: { fontSize: 14, lineHeight: 20, color: C.fg, textAlign: 'center' },
  input: { marginTop: 8, height: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, backgroundColor: C.bg, paddingHorizontal: 10, fontSize: 16, color: C.fg },
});
