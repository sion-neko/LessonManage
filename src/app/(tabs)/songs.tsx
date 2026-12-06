import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { SwipeDelete, useDeleter } from '@/components/delete-sheet';
import { FolderHeader } from '@/components/folder-header';
import { useNotice } from '@/components/notice';
import { Dialog, DialogButtons, dialogStyles } from '@/components/dialog';
import { Blank, ListGroup, ListRow, PlusButton, SectionLabel } from '@/components/ui';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import { fmtDate } from '@/lib/date';
import { lessonsOf, songsOf, useLoadedState } from '@/state/app-state';

export default function SongsScreen() {
  const { data, folder, act } = useLoadedState();
  // 最後にレッスンで扱った日を添えて、新しい順に（今やっている曲が上に来る）。まだ扱っていない曲は、足した順にその下へ
  const lessons = lessonsOf(data, folder?.id);
  const lastOf = (id: string) => lessons.find((l) => l.topics.some((t) => t.kind === 'song' && t.songId === id))?.date ?? '';
  const songs = songsOf(data, folder?.id)
    .map((s) => ({ ...s, last: lastOf(s.id) }))
    .sort((a, b) => (a.last === b.last ? 0 : a.last < b.last ? 1 : -1));
  const del = useDeleter();
  const notice = useNotice();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');

  const add = async () => {
    const t = title.trim();
    if (!t || !folder) return;
    const r = await act((db) => repo.addOrFindSong(db, folder.id, t));
    setAdding(false);
    // 同じ名前の曲がすでにあれば、新しく作らずにその曲を使う（枠が消えてから知らせる。枠の上には出ないため）
    if (r.existed) setTimeout(() => notice.show(`すでにある「${r.title}」を使います`), 350);
  };

  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {songs.length === 0 ? (
          <Blank title="曲はまだありません" body="右下の＋か、レッスンページのトピックの「＋ 追加」から足せます。" />
        ) : (
          <>
            <SectionLabel>曲</SectionLabel>
            <ListGroup>
              {songs.map((s, i) => (
                <SwipeDelete key={s.id} onDelete={() => del.song(s)}>
                  <ListRow
                    title={s.title}
                    sub={[s.last ? `最後のレッスン ${fmtDate(s.last)}` : 'まだレッスンで扱っていない', s.sub].filter(Boolean).join('・')}
                    last={i === songs.length - 1}
                    onPress={() => router.push({ pathname: '/song/[id]', params: { id: s.id } })}
                  />
                </SwipeDelete>
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
      <PlusButton
        label="曲を追加"
        onPress={() => {
          setTitle('');
          setAdding(true);
        }}
      />

      {/* 足したら一覧のまま。曲名を書いている途中で外を押して閉じないように、閉じるのは「やめる」だけ */}
      <Dialog visible={adding} onClose={() => setAdding(false)} closeOnBackdrop={false}>
        <View style={dialogStyles.body}>
          <Text style={dialogStyles.title}>曲を追加</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="曲名"
            placeholderTextColor={C.muted}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={add}
            style={styles.input}
            accessibilityLabel="曲名"
          />
        </View>
        <DialogButtons
          buttons={[
            { label: 'やめる', onPress: () => setAdding(false) },
            { label: '追加', strong: true, disabled: !title.trim(), onPress: add },
          ]}
        />
      </Dialog>
      {del.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  input: { marginTop: 8, height: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, backgroundColor: C.bg, paddingHorizontal: 10, fontSize: 16, color: C.fg },
});
