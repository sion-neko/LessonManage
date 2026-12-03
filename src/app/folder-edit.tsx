import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { FolderForm } from '@/components/folder-form';
import { C } from '@/constants/colors';
import { useLoadedState } from '@/state/app-state';
import { usePlayer } from '@/state/player';
import { useRecorder } from '@/state/recorder';

// フォルダの追加（id なし）と編集（id あり）。編集では、いちばん下から削除できる
export default function FolderEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, addFolder, updateFolder, folderContents, deleteFolder } = useLoadedState();
  const folder = id ? data.folders.find((f) => f.id === id) : undefined;
  const player = usePlayer();
  const rec = useRecorder();
  const [confirm, setConfirm] = useState<{ lessons: number; songs: number; recordings: number } | null>(null);

  if (id && !folder) return null; // 削除した直後

  if (folder && confirm) {
    // 確かめてから消す。レッスン・曲・録音もまとめて消えるので、件数を見せる
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
        <Text style={styles.title}>「{folder.name}」を削除</Text>
        <Text style={styles.warn}>
          レッスン{confirm.lessons}件、曲{confirm.songs}曲、録音{confirm.recordings}件も消えます。元に戻せません。
        </Text>
        <Pressable
          onPress={async () => {
            // 録音中に消すと、止めたときに保存先がなくなる
            if (rec.target?.folderId === folder.id) {
              Alert.alert('録音中は削除できません', 'このフォルダで録音しています。録音を止めてから削除してください。');
              return;
            }
            // 流している録音が消えるなら、先に止める（再生バーも消えて止められなくなるため）
            const playing = player.recId ? data.recordings.find((r) => r.id === player.recId) : undefined;
            if (playing?.folderId === folder.id) player.close();
            await deleteFolder(folder.id);
            router.back();
          }}
          style={({ pressed }) => [styles.danger, pressed && { opacity: 0.6 }]}
          accessibilityRole="button">
          <Text style={styles.dangerText}>削除</Text>
        </Pressable>
        <Pressable onPress={() => setConfirm(null)} style={styles.sub} accessibilityRole="button">
          <Text style={styles.subText}>やめる</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{folder ? 'フォルダ名の編集' : 'フォルダを追加'}</Text>
      <FolderForm
        initialName={folder?.name}
        submitLabel={folder ? '保存' : '追加'}
        onSubmit={async (name) => {
          if (folder) await updateFolder(folder.id, name);
          else await addFolder(name);
          router.back();
        }}
      />
      {folder && (
        <Pressable onPress={async () => setConfirm(await folderContents(folder.id))} style={styles.sub} accessibilityRole="button">
          <Text style={[styles.subText, { color: C.rec }]}>このフォルダを削除</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}


const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  body: { padding: 16, paddingTop: 28, gap: 10 },
  title: { marginBottom: 8, fontSize: 17, fontWeight: '700', color: C.fg, textAlign: 'center' },
  warn: { fontSize: 15, lineHeight: 24, color: C.muted, marginBottom: 6 },
  danger: { height: 54, borderRadius: 14, backgroundColor: C.rec, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  sub: { alignItems: 'center', paddingVertical: 14 },
  subText: { fontSize: 16, color: C.accentDark },
});
