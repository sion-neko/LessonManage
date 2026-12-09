import { router } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FolderHeader } from '@/components/folder-header';
import { Icon } from '@/components/icon';
import { RecordDock } from '@/components/play-bar';
import { AtPlay } from '@/components/line-list';
import { OrderSwitch } from '@/components/lesson-parts';
import { RecTrack } from '@/components/rec-track';
import { Blank, GoButton } from '@/components/ui';
import { C } from '@/constants/colors';
import type { AppData, Lesson, Recording, Topic } from '@/data/types';
import { chapterSegments } from '@/lib/chapters';
import { currentLineId, learnedBlocks } from '@/lib/learned-order';
import { fmtDate } from '@/lib/date';
import { colorOf, topicColors } from '@/lib/topic-color';
import { lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';
import { useLearnedOrder } from '@/state/learned-order';
import { usePlayer } from '@/state/player';
import { fmtDur, useRecorder } from '@/state/recorder';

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

  const lessonRec = data.recordings.find((r) => r.kind === 'lesson' && r.lessonId === lesson.id);

  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {/* レッスンのページへのリンク：やることの上に、日付の見出しとして。やることは押せない（リンクと中身を分ける） */}
        <Pressable onPress={openLesson} style={({ pressed }) => [styles.lessonLink, pressed && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.lessonDate}>{fmtDate(lesson.date)}のレッスン</Text>
          <View style={styles.openRow}>
            <Text style={styles.openText}>ページを開く</Text>
            <Icon name="chevron" size={13} color={C.accent} />
          </View>
        </Pressable>
        {/* やること：色の面をやめ、左の紺の線だけで区切る（design/prototypes/look-5-navy.html） */}
        <View style={styles.hw}>
          <Text style={styles.hwTitle}>やること</Text>
          {lesson.homework.length === 0 && <Text style={styles.hwEmpty}>レッスンのページで書くと、ここに出ます</Text>}
          {lesson.homework.map((h) => (
            <Text key={h.id} style={styles.hwText}>
              {h.text}
            </Text>
          ))}
        </View>
        <Learned data={data} lesson={lesson} rec={lessonRec} />
      </ScrollView>
      <RecordDock label="個人練を録音" onRecord={recordPractice} shrink bottom={12} />
    </View>
  );
}

const goSong = (t: Topic | null) => (t?.kind === 'song' ? () => router.push({ pathname: '/song/[id]', params: { id: t.songId } }) : undefined);

// 学んだこと：1つの白い面にまとめる。レッスン録音があれば、頭に再生ボタンと録音の線（チャプターの色、目盛り＝学んだこと・しおりの時間）。
// 並びはレッスンページと同じ（lib/learned-order.ts）。右上で時間順とトピックごとを切り替える。
// トピックは色の四角と名前の小見出し（曲は押すとその曲のページへ）。時間のある行は右の「▶12:40」で、その位置から流れる。
// 流れている行だけ ❚❚ になり、押すと止まる（▶ はたくさんあるので、❚❚ になるのはいつも1つだけ）
function Learned({ data, lesson, rec }: { data: AppData; lesson: Lesson; rec?: Recording }) {
  const p = usePlayer();
  const [order, setOrder] = useLearnedOrder();
  const blocks = learnedBlocks(lesson, order);
  if (blocks.length === 0 && !rec) return null;
  const colors = topicColors(lesson.topics);
  const on = !!rec && p.recId === rec.id;
  const dur = rec ? (on && p.duration ? p.duration : rec.duration) : 0;
  const pins = lesson.learned.filter((n) => n.at != null).map((n) => n.at as number);
  const keyColor = (k: string | null) => colorOf(colors, k);
  const nowId = on ? currentLineId(lesson, p.position) : null;
  const switcher = blocks.length > 0 && lesson.topics.length > 0 && <OrderSwitch value={order} onChange={setOrder} />;
  return (
    <View style={a.card}>
      {rec ? (
        <>
          <View style={a.recHead}>
            <Pressable
              onPress={() => (on ? p.toggle() : p.play(rec))}
              style={({ pressed }) => [a.play, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={on && p.playing ? '一時停止' : 'レッスンの録音を再生'}>
              <Icon name={on && p.playing ? 'pause' : 'play'} size={16} color="#fff" />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={a.title}>学んだこと</Text>
              <Text style={a.recSub}>{on && p.position > 0 ? `レッスンの録音 ${fmtDur(p.position)} / ${fmtDur(dur)}` : `レッスンの録音 ${fmtDur(dur)}`}</Text>
            </View>
            {switcher}
          </View>
          {dur > 0 && (
            <View style={a.track}>
              <RecTrack segs={chapterSegments(lesson, dur)} dur={dur} colorOf={keyColor} pins={pins} pos={on ? p.position : null} />
            </View>
          )}
        </>
      ) : (
        <View style={[a.recHead, { marginBottom: 4 }]}>
          <Text style={[a.title, { flex: 1 }]}>学んだこと</Text>
          {switcher}
        </View>
      )}
      {blocks.map((g) => (
        <View key={g.key} style={a.group}>
          {(g.topic || lesson.topics.length > 0) && (
            <Pressable onPress={goSong(g.topic)} disabled={g.topic?.kind !== 'song'} style={a.head}>
              <View style={[a.sq, { backgroundColor: keyColor(g.topic?.key ?? null) }]} />
              <Text style={[a.headText, !g.topic && { color: C.muted }]} numberOfLines={1}>
                {g.topic ? topicLabel(data, g.topic) : 'トピックなし'}
              </Text>
              {g.topic?.kind === 'song' && <Icon name="chevron" size={12} color={C.chevron} />}
            </Pressable>
          )}
          {g.lines.map((n, i) => {
            const playing = n.id === nowId && p.playing;
            return (
              <View key={n.id} style={[a.row, i > 0 && a.rowSep]}>
                <Text style={a.text}>{n.text}</Text>
                {rec && n.at != null && (
                  <Pressable
                    onPress={() => (n.id === nowId ? p.toggle() : p.play(rec, n.at))}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={playing ? '一時停止' : `${fmtDur(n.at)}から再生`}>
                    <AtPlay at={n.at} color={keyColor(g.topic?.key ?? null)} playing={playing} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
const a = StyleSheet.create({
  card: { marginTop: 18, marginHorizontal: 12, borderRadius: 16, backgroundColor: C.card, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  recHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  play: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: C.fg },
  recSub: { marginTop: 1, fontSize: 13, color: C.muted, fontVariant: ['tabular-nums'] },
  track: { marginTop: 12, marginBottom: 4 },
  group: { marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  sq: { width: 8, height: 8, borderRadius: 2 },
  headText: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: C.fg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7 },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e8ebf0' },
  text: { flex: 1, fontSize: 17, lineHeight: 24, color: C.fg },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  lessonLink: { flexDirection: 'row', alignItems: 'center', marginTop: 6, marginHorizontal: 20, paddingVertical: 6 },
  lessonDate: { flex: 1, fontSize: 15, fontWeight: '600', color: C.muted },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  openText: { fontSize: 15, fontWeight: '600', color: C.accent },
  hw: { marginTop: 6, marginHorizontal: 20, paddingLeft: 14, paddingVertical: 2, borderLeftWidth: 3, borderLeftColor: C.accent },
  hwTitle: { marginBottom: 2, fontSize: 13, fontWeight: '700', color: C.muted },
  hwEmpty: { paddingVertical: 4, fontSize: 17, color: C.muted },
  hwText: { paddingVertical: 4, fontSize: 17, fontWeight: '700', lineHeight: 25, color: C.fg },
});
