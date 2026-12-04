import { router } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FolderHeader } from '@/components/folder-header';
import { Icon } from '@/components/icon';
import { RecordDock } from '@/components/play-bar';
import { Blank, GoButton } from '@/components/ui';
import { C } from '@/constants/colors';
import type { AppData, Line, Topic } from '@/data/types';
import { fmtDate } from '@/lib/date';
import { byTime, lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';
import { useRecorder } from '@/state/recorder';

// ホーム：選んでいるフォルダの直近のレッスンを1画面で
export default function HomeScreen() {
  const { data, folder, addLesson } = useLoadedState();
  const lesson = lessonsOf(data, folder?.id)[0];
  const rec = useRecorder();
  // 個人練：録る前の録音の画面を開き、そこで曲を選んで録り始める
  const recordPractice = () => {
    if (rec.target) Alert.alert('録音中です', 'ほかの録音を止めてから');
    else if (lesson) router.push({ pathname: '/recording', params: { lessonId: lesson.id, from: 'home' } });
  };

  // 連打で同じ日のレッスンが2つできないように、作っている間は受け付けない
  const creating = useRef(false);
  const newLesson = async () => {
    if (!folder || creating.current) return;
    creating.current = true;
    try {
      const id = await addLesson(folder.id);
      router.push({ pathname: '/lesson/[id]', params: { id } });
    } finally {
      creating.current = false;
    }
  };

  const openLesson = () => lesson && router.push({ pathname: '/lesson/[id]', params: { id: lesson.id } });

  if (!lesson) {
    return (
      <View style={styles.screen}>
        <FolderHeader />
        <ScrollView>
          <Blank title={`${folder?.name ?? ''}のレッスンはまだありません`} body="レッスンの日に作ると、学んだこととやることがここに出ます。">
            <GoButton label="最初のレッスン" icon="plus" onPress={newLesson} />
          </Blank>
        </ScrollView>
      </View>
    );
  }

  // 学んだことをトピックごとに（トピックなしの行を先頭に）
  const groups: Group[] = [null, ...lesson.topics]
    // 名前のないしおり（しおり 1…）は再生画面の中だけで使うので、ホームには出さない
    .map((t) => ({ topic: t, lines: byTime(lesson.learned.filter((n) => !n.bookmark && n.topicKey === (t ? t.key : null))) }))
    .filter((g) => g.lines.length > 0);

  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {/* レッスンのページへのリンク：やることの枠の上に、日付の見出しとして。やることの枠は押せない（リンクと中身を分ける） */}
        <Pressable onPress={openLesson} style={({ pressed }) => [styles.lessonLink, pressed && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.lessonDate}>{fmtDate(lesson.date)}のレッスン</Text>
          <View style={styles.openRow}>
            <Text style={styles.openText}>ページを開く</Text>
            <Icon name="chevron" size={13} color={C.accent} />
          </View>
        </Pressable>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>やること</Text>
          {lesson.homework.length === 0 && <Text style={styles.hwEmpty}>レッスンのページで書くと、ここに出ます</Text>}
          {lesson.homework.map((h) => (
            <View key={h.id} style={styles.hwRow}>
              <View style={styles.hwDot} />
              <Text style={styles.hwText}>{h.text}</Text>
            </View>
          ))}
        </View>
        <Learned groups={groups} data={data} />
      </ScrollView>
      <RecordDock label="個人練を録音" onRecord={recordPractice} shrink bottom={12} />
    </View>
  );
}

type Group = { topic: Topic | null; lines: Line[] };

const goSong = (t: Topic | null) => (t?.kind === 'song' ? () => router.push({ pathname: '/song/[id]', params: { id: t.songId } }) : undefined);

// 学んだこと：やることと同じく1つの枠にまとめ、題を付ける。トピックは枠の中の灰色の小見出し（曲は押すとその曲のページへ）、行は灰色の点
// トピックごとに枠を分けると細切れで、何のまとまりか分からなかったため
function Learned({ groups, data }: { groups: Group[]; data: AppData }) {
  if (groups.length === 0) return null;
  return (
    <View style={a.card}>
      <Text style={a.title}>学んだこと</Text>
      {groups.map((g, i) => (
        <View key={g.topic?.key ?? 'none'} style={i > 0 && a.sep}>
          {g.topic && (
            <Pressable onPress={goSong(g.topic)} disabled={g.topic.kind !== 'song'} style={a.head}>
              <Text style={a.headText} numberOfLines={1}>{topicLabel(data, g.topic)}</Text>
              {g.topic.kind === 'song' && <Icon name="chevron" size={13} color={C.chevron} />}
            </Pressable>
          )}
          {g.lines.map((n) => (
            <View key={n.id} style={a.row}>
              <View style={a.dot} />
              <Text style={a.text}>{n.text}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
const a = StyleSheet.create({
  card: { marginTop: 12, marginHorizontal: 16, borderRadius: 18, backgroundColor: C.card, padding: 18, paddingBottom: 12 },
  title: { marginBottom: 6, fontSize: 22, fontWeight: '800', color: C.fg },
  sep: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  headText: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: C.muted },
  row: { flexDirection: 'row', paddingVertical: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.bullet, marginTop: 10, marginLeft: 2, marginRight: 9 },
  text: { flex: 1, fontSize: 16, lineHeight: 24, color: C.fg },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  hero: { marginTop: 8, marginHorizontal: 16, borderRadius: 18, backgroundColor: C.heroBg, padding: 18 },
  lessonLink: { flexDirection: 'row', alignItems: 'center', marginTop: 10, marginHorizontal: 20, paddingVertical: 6 },
  lessonDate: { flex: 1, fontSize: 15, fontWeight: '600', color: C.muted },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  openText: { fontSize: 15, fontWeight: '600', color: C.accent },
  heroTitle: { marginBottom: 6, fontSize: 22, fontWeight: '800', color: C.fg },
  hwRow: { flexDirection: 'row', paddingVertical: 5 },
  hwDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent, marginTop: 10, marginLeft: 2, marginRight: 8 },
  hwEmpty: { paddingVertical: 5, fontSize: 15, color: '#b8a36a' },
  hwText: { flex: 1, fontSize: 17, fontWeight: '600', lineHeight: 25, color: C.fg },
  dock: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: C.bg },
});
