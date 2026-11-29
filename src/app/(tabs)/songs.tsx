import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { SwipeDelete, useDeleter } from '@/components/delete-sheet';
import { FolderHeader } from '@/components/folder-header';
import { Dialog, DialogButtons, dialogStyles } from '@/components/dialog';
import { Blank, ListGroup, ListRow, PlusButton, SectionLabel } from '@/components/ui';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import { songsOf, useLoadedState } from '@/state/app-state';

export default function SongsScreen() {
  const { data, folder, act } = useLoadedState();
  const songs = songsOf(data, folder?.id);
  const del = useDeleter();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  // 足した曲のページは、枠が消えきってから開く
  const added = useRef<string | null>(null);

  const add = async () => {
    const t = title.trim();
    if (!t || !folder) return;
    added.current = await act((db) => repo.addSong(db, folder.id, t));
    setAdding(false);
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
                    sub={s.sub}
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

      <Dialog
        visible={adding}
        onClose={() => setAdding(false)}
        onClosed={() => {
          const id = added.current;
          added.current = null;
          if (id) router.push({ pathname: '/song/[id]', params: { id } });
        }}>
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
