import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { SwipeDelete, useDeleter } from '@/components/delete-sheet';
import { FolderHeader } from '@/components/folder-header';
import { Blank, ListGroup, ListRow, PlusButton, SectionLabel } from '@/components/ui';
import { C } from '@/constants/colors';
import { fmtDateLong } from '@/lib/date';
import { lessonsOf, useLoadedState } from '@/state/app-state';

export default function LessonsScreen() {
  const { data, folder, addLesson } = useLoadedState();
  const lessons = lessonsOf(data, folder?.id);
  const del = useDeleter();
  const newLesson = async () => {
    if (!folder) return;
    const id = await addLesson(folder.id);
    router.push({ pathname: '/lesson/[id]', params: { id } });
  };
  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {lessons.length === 0 ? (
          <Blank title="レッスンはまだありません" body="右下の＋で、今日のレッスンを作れます。" />
        ) : (
          <>
            <SectionLabel>{folder?.teacher}</SectionLabel>
            <ListGroup>
              {lessons.map((l, i) => (
                <SwipeDelete key={l.id} onDelete={() => del.lesson(l)}>
                  <ListRow
                    title={fmtDateLong(l.date)}
                    sub={l.learned[0]?.text ?? '（まだ何も書いていない）'}
                    last={i === lessons.length - 1}
                    onPress={() => router.push({ pathname: '/lesson/[id]', params: { id: l.id } })}
                  />
                </SwipeDelete>
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
      <PlusButton label="新しいレッスン" onPress={newLesson} />
      {del.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
});
