import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { PopupMenu, type Anchor } from '@/components/popup-menu';
import { Sheet } from '@/components/sheet';
import { SongPicker, songTitle, type SongChoice } from '@/components/song-picker';
import { useScreenInsets } from '@/components/rec-bar';
import { C } from '@/constants/colors';
import { fmtDate } from '@/lib/date';
import { lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';
import { useRecorder, type RecTarget } from '@/state/recorder';

// 音の大きさの表示：流さずに、その場で伸び縮みする棒（流れる波形はどうしてもかくついたのでやめた）。
// 真ん中ほど高く、端ほど低い。棒ごとに少しずつ違う動きにして、生きている感じを出す
const BARS = 15;
const WAVE_H = 80;
const BAR_MIN = 6;

// 録音の画面（白。ほかの画面と同じ）。録音中はふつう操作しないので、画面はできるだけ単純にする。
// 左上の「閉じる」：録っている間は録音したまま前の画面に戻る（下に赤い帯が出る）。一時停止中は保存して閉じる。
// 個人練・曲の録音は、録る前の状態で開く：曲を選び、メモを書いて、赤丸で録り始める（docs/requirements.md「録音」）。
// 選んだ曲名と、やること・その曲で学んだことを大きく出す（練習しながら見られるように）。止めたら保存して閉じる
// 開き方：個人練は ?lessonId=、曲ページからは ?songId=。何も付けないと、録っている録音を出す
export default function RecordingScreen() {
  const { data } = useLoadedState();
  const rec = useRecorder();
  const insets = useScreenInsets();
  const params = useLocalSearchParams<{ lessonId?: string; songId?: string; from?: string }>();

  // 録る前に決めておく録音の中身。録っている間は rec.target が持つ。
  // 録っている途中で開いたときは、その録音の中身を元にする（止めたあとに続けて録れるように）。レッスンの録音は続けて録らない
  const [draft] = useState<RecTarget | null>(() => {
    const cur = rec.target;
    if (!cur) return draftFrom(data, params);
    if (cur.kind === 'lesson') return null;
    return { kind: cur.kind, folderId: cur.folderId, lessonId: cur.lessonId, songId: cur.songId, fromSong: cur.fromSong };
  });
  const [choice, setChoice] = useState<SongChoice>(rec.target?.songId ?? draft?.songId ?? null);
  const [note, setNote] = useState(rec.target?.note ?? '');
  const [linkLesson, setLinkLesson] = useState(rec.target?.linkLesson ?? true);
  const [picker, setPicker] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [menu, setMenu] = useState<Anchor | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // 破棄の確認シートが閉じきってから捨てて閉じる（閉じる途中で画面ごと消すと、シートが下へずれて消える）
  const afterDiscard = useRef(false);
  const moreRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [stopping, setStopping] = useState(false);

  const t = rec.target;
  const recording = !!t;

  // 録っておらず、録る前でもない（別の画面で完了したなど）なら閉じる
  useEffect(() => {
    if (!t && !stopping && !draft) router.back();
  }, [t, stopping, draft]);
  const paused = recording && rec.paused;

  const ctx: RecTarget | null = t ?? (draft ? { ...draft, songId: choice } : null);
  if (!ctx) return <View style={styles.screen} />;

  const lesson = ctx.lessonId ? data.lessons.find((l) => l.id === ctx.lessonId) : undefined;
  const song = ctx.songId ? data.songs.find((s) => s.id === ctx.songId) : undefined;
  const linked = !ctx.fromSong || (t ? t.linkLesson !== false : linkLesson);
  const title = ctx.kind === 'lesson' && lesson ? `${fmtDate(lesson.date)}のレッスン` : ctx.kind === 'practice' && linked ? '個人練' : '曲の録音';

  const begin = async () => {
    if (!draft) return;
    await rec.start({ ...draft, songId: choice, note, linkLesson });
  };
  // 真ん中のボタン：録る前は録り始め、録っている間は一時停止、一時停止中は続きを録る（iPhone のボイスメモと同じ）
  const main = () => (!recording ? begin() : paused ? rec.resume() : rec.pause());
  // 閉じる：録っている間は録音したまま戻る（どの画面にも赤い帯が出る）。一時停止中は、録り終えたものとして保存して閉じる。
  // ホームから録ったときは、保存した録音が並ぶところ（曲ページの録音、曲なしならレッスンページの個人練）を開く
  const close = async () => {
    if (!paused) {
      router.back();
      return;
    }
    await save();
  };
  // 止めて保存して閉じる（•••の「保存して閉じる」と、一時停止中の「閉じる」）
  const save = async () => {
    setStopping(true);
    const saved = rec.target;
    const id = await rec.stop();
    router.back();
    if (!id || !saved || params.from !== 'home') return;
    if (saved.songId) router.push({ pathname: '/song/[id]', params: { id: saved.songId, view: 'rec' } });
    else if (saved.lessonId) router.push({ pathname: '/lesson/[id]', params: { id: saved.lessonId, view: 'pr' } });
  };
  const discard = async () => {
    setStopping(true);
    await rec.discard();
    router.back();
  };
  const changeNote = (v: string) => {
    setNote(v);
    if (t) rec.update({ note: v });
  };
  const changeLink = () => {
    setLinkLesson(!linkLesson);
    if (t) rec.update({ linkLesson: !linkLesson });
  };

  // 個人練で出すもの：やること、選んだ曲で学んだこと（曲なしなら学んだことをすべて）。
  // 曲だけの録音は、その曲をトピックにした直近のレッスンで学んだこと
  const songLesson =
    ctx.kind !== 'lesson' && ctx.songId && (!lesson || !linked)
      ? [...data.lessons]
          .sort((a, b) => (a.date < b.date ? 1 : -1))
          .find((l) => l.folderId === ctx.folderId && l.topics.some((x) => x.kind === 'song' && x.songId === ctx.songId))
      : undefined;
  const src = ctx.kind === 'practice' && linked ? lesson : songLesson;
  const homework = ctx.kind === 'practice' && linked && lesson ? lesson.homework : [];
  const learned =
    ctx.kind !== 'lesson' && src
      ? src.learned.filter((n) => {
          if (!ctx.songId) return true;
          const tp = src.topics.find((x) => x.key === n.topicKey);
          return tp?.kind === 'song' && tp.songId === ctx.songId;
        })
      : [];

  return (
    // キーボードが出ても画面は縮めない（縮めると、メモと時間・音の大きさが重なる）。メモは上にあるので隠れない。
    // メモを書いている間に、ほかのところを押すとキーボードを閉じる
    <Pressable style={[styles.screen, { paddingTop: insets.top }]} onPress={Keyboard.dismiss} accessible={false}>
      <View style={styles.bar}>
        <Pressable onPress={close} disabled={stopping} style={styles.close} hitSlop={8} accessibilityRole="button">
          <Icon name="closeDown" size={18} color={C.accent} />
          <Text style={styles.closeText}>閉じる</Text>
        </Pressable>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        {/* •••：保存して閉じる・破棄。録り始めてから出す */}
        <View style={styles.moreWrap}>
          {recording && (
            <Pressable
              ref={moreRef}
              onPress={() => moreRef.current?.measureInWindow((x, y, w, h) => setMenu({ top: y + h + 6, right: 12 }))}
              disabled={stopping}
              style={styles.more}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="そのほか">
              <Icon name="more" size={22} color={C.accent} />
            </Pressable>
          )}
        </View>
      </View>

      {/* 上：曲名と、その下に小さくメモ（タップするとその場で書ける） */}
      {ctx.kind !== 'lesson' && (
        <View style={styles.head}>
          {/* 録る前は押して曲を選べる。録り始めたら変えない */}
          <Pressable
            disabled={recording}
            onPress={() => setPicker(true)}
            style={styles.songRow}
            accessibilityRole="button"
            accessibilityLabel={recording ? undefined : '録音内容を選ぶ'}>
            {song && <Icon name="note" size={18} color={C.muted} />}
            <Text style={styles.song} numberOfLines={2}>
              {song ? song.title : songTitle(data.songs, ctx.songId)}
            </Text>
            {!recording && <Icon name="down" size={18} color={C.muted} />}
          </Pressable>
          {memoOpen ? (
            <TextInput
              value={note}
              onChangeText={changeNote}
              autoFocus
              multiline
              submitBehavior="blurAndSubmit"
              onBlur={() => setMemoOpen(false)}
              onSubmitEditing={() => setMemoOpen(false)}
              returnKeyType="done"
              style={styles.memoInput}
              accessibilityLabel="メモ"
            />
          ) : (
            <Pressable onPress={() => setMemoOpen(true)} style={styles.memo} hitSlop={8} accessibilityRole="button" accessibilityLabel="メモを書く">
              <Icon name="pen" size={15} color={note ? C.fg : C.muted} />
              <Text style={[styles.memoText, !!note && { color: C.fg }]} numberOfLines={3}>
                {note || 'メモ'}
              </Text>
            </Pressable>
          )}
          {ctx.fromSong && lesson && (
            <Pressable onPress={changeLink} style={styles.toggle} accessibilityRole="checkbox" accessibilityState={{ checked: linked }}>
              <View style={[styles.box, linked && styles.boxOn]}>{linked && <Icon name="check" size={12} color="#fff" />}</View>
              <Text style={styles.toggleText}>{fmtDate(lesson.date)}のレッスン後の個人練</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 真ん中：時間と波形を大きく */}
      <View style={styles.meter}>
        <View style={[styles.state, !recording && { opacity: 0 }]}>
          <View style={[styles.dot, paused && { backgroundColor: C.muted }]} />
          <Text style={[styles.stateText, paused && { color: C.muted }]}>{paused ? '一時停止中' : '録音中'}</Text>
        </View>
        <RecTime elapsed={rec.elapsed} running={recording && !paused} style={[styles.time, !recording && { color: C.chevron }]} />
        {/* 音の大きさ：真ん中の棒がその場で伸び縮みする。録る前・一時停止中は低く止まる */}
        <Wave elapsed={rec.elapsed} level={rec.level} active={recording && !paused} />
      </View>

      {/* 下：やること・学んだこと（練習しながら見られるように）。多いときはこの中でスクロール */}
      {(homework.length > 0 || (learned.length > 0 && src)) && (
        <ScrollView style={styles.notes} contentContainerStyle={{ padding: 16, gap: 14 }}>
          {homework.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={styles.cap}>やること</Text>
              {homework.map((h) => (
                <Text key={h.id} style={styles.big}>
                  {h.text}
                </Text>
              ))}
            </View>
          )}
          {learned.length > 0 && src && (
            <View style={{ gap: 4 }}>
              <Text style={styles.cap}>学んだこと</Text>
              {learned.map((n) => {
                const tp = src.topics.find((x) => x.key === n.topicKey);
                return (
                  <Text key={n.id} style={styles.mid}>
                    {!ctx.songId && tp ? `${topicLabel(data, tp)}：` : ''}
                    {n.text}
                  </Text>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      {/* いちばん下：真ん中に録音・一時停止・再開のボタン */}
      <View style={[styles.btnWrap, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.side} />
        <View style={styles.mainCol}>
          <Pressable
            onPress={main}
            disabled={stopping}
            style={styles.ring}
            accessibilityRole="button"
            accessibilityLabel={!recording ? '録音を始める' : paused ? '続きを録る' : '一時停止'}>
            {recording && !paused ? (
              <View style={styles.pauseIcon}>
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
            ) : (
              <View style={styles.recDot} />
            )}
          </Pressable>
          <Text style={styles.btnLabel}>{!recording ? '録音' : paused ? '再開' : '一時停止'}</Text>
        </View>
        <View style={styles.side} />
      </View>

      {draft && (
        <SongPicker
          folderId={draft.folderId}
          lessonId={draft.lessonId}
          visible={picker}
          choice={choice}
          onChoose={setChoice}
          onClose={() => setPicker(false)}
        />
      )}

      <PopupMenu
        visible={!!menu}
        anchor={menu}
        onClose={() => setMenu(null)}
        items={[
          { key: 'save', label: '保存して閉じる', icon: 'check', onPress: save },
          { key: 'discard', label: '破棄', icon: 'close', onPress: () => setConfirmDiscard(true) },
        ]}
      />
      <Sheet
        visible={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onClosed={() => {
          if (!afterDiscard.current) return;
          afterDiscard.current = false;
          discard();
        }}>
        <Text style={styles.sheetTitle}>この録音を破棄</Text>
        <Text style={styles.sheetNote}>録った音は保存されず、元に戻せません。</Text>
        <Pressable
          onPress={() => {
            afterDiscard.current = true;
            setConfirmDiscard(false);
          }}
          style={styles.danger}
          accessibilityRole="button">
          <Text style={styles.dangerText}>破棄</Text>
        </Pressable>
        <Pressable onPress={() => setConfirmDiscard(false)} style={{ alignItems: 'center', paddingVertical: 14 }} accessibilityRole="button">
          <Text style={{ fontSize: 16, color: C.accentDark }}>やめる</Text>
        </Pressable>
      </Sheet>
    </Pressable>
  );
}

// 録音中の時間。iPhone のボイスメモと同じく 00:05.43 の形で、0.01秒まで刻々と進める。
// 録音から時間を受け取るのは0.1秒ごとなので、その間は画面の描きかえごとに、受け取ってからの経過を足して数える
// （画面全体を描きかえないよう、時間の文字だけをこの中で動かす）
// 音の大きさを、並べた棒の高さで見せる。届くたびに各棒の高さを0.15秒かけてなめらかに変える。
// 棒ごとの高さ＝音の大きさ×真ん中ほど高い形×毎回少し揺らす数（同じ形のまま上下するだけだと機械っぽいので）
function Wave({ elapsed, level, active }: { elapsed: number; level: number; active: boolean }) {
  return (
    <View style={styles.wave}>
      {Array.from({ length: BARS }, (_, i) => (
        <WaveBar key={i} i={i} elapsed={elapsed} level={level} active={active} />
      ))}
    </View>
  );
}

function WaveBar({ i, elapsed, level, active }: { i: number; elapsed: number; level: number; active: boolean }) {
  const h = useSharedValue(BAR_MIN);
  useEffect(() => {
    const x = (i - (BARS - 1) / 2) / ((BARS - 1) / 2); // -1〜1
    const shape = 0.35 + 0.65 * Math.cos((x * Math.PI) / 2);
    const jitter = 0.7 + 0.3 * Math.random();
    const to = active ? BAR_MIN + (WAVE_H - BAR_MIN) * Math.min(1, level * 1.2) * shape * jitter : BAR_MIN;
    h.set(withTiming(to, { duration: active ? 150 : 300, easing: Easing.out(Easing.quad) }));
  }, [i, elapsed, level, active, h]);
  const style = useAnimatedStyle(() => ({ height: h.get() }));
  return <Animated.View style={[styles.waveBar, style]} />;
}

function RecTime({ elapsed, running, style }: { elapsed: number; running: boolean; style: StyleProp<TextStyle> }) {
  const [shown, setShown] = useState(elapsed);
  const base = useRef({ sec: elapsed, at: Date.now() });
  useEffect(() => {
    base.current = { sec: elapsed, at: Date.now() };
    if (!running) setShown(elapsed);
  }, [elapsed, running]);
  useEffect(() => {
    if (!running) return;
    let id = 0;
    const tick = () => {
      const b = base.current;
      // 次の時間が届くまでに数えすぎないよう、0.15秒より先には進めない
      setShown(b.sec + Math.min((Date.now() - b.at) / 1000, 0.15));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running]);
  return <Text style={style}>{fmtRecTime(shown)}</Text>;
}

function fmtRecTime(sec: number) {
  const cs = Math.max(0, Math.floor(sec * 100));
  const m = Math.floor(cs / 6000);
  const ss = Math.floor((cs % 6000) / 100);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(ss)}.${pad(cs % 100)}`;
}

// 開いたときの録音の中身。
// 個人練：曲は、このフォルダで前回録音した曲（前回が曲なしなら曲なし）。まだなければ、このレッスンで扱った最初の曲。
// 曲ページから：その曲で、既定でそのフォルダの直近のレッスン後の個人練にする
function draftFrom(data: ReturnType<typeof useLoadedState>['data'], params: { lessonId?: string; songId?: string }): RecTarget | null {
  if (params.lessonId) {
    const lesson = data.lessons.find((l) => l.id === params.lessonId);
    if (!lesson) return null;
    const last = data.recordings.find((r) => r.folderId === lesson.folderId && r.kind === 'practice');
    const first = lesson.topics.flatMap((x) => (x.kind === 'song' ? [x.songId] : []))[0] ?? null;
    return { kind: 'practice', folderId: lesson.folderId, lessonId: lesson.id, songId: last ? last.songId : first };
  }
  if (params.songId) {
    const song = data.songs.find((s) => s.id === params.songId);
    if (!song) return null;
    const latest = lessonsOf(data, song.folderId)[0];
    return { kind: latest ? 'practice' : 'song', folderId: song.folderId, lessonId: latest?.id ?? null, songId: song.id, fromSong: true };
  }
  return null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.card },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  close: { width: 70, flexDirection: 'row', alignItems: 'center', gap: 2 },
  closeText: { color: C.accent, fontSize: 16 },
  barTitle: { flex: 1, textAlign: 'center', color: C.fg, fontSize: 16, fontWeight: '700' },
  head: { alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingTop: 12 },
  songRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  song: { color: C.fg, fontSize: 26, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  memo: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingVertical: 4 },
  memoText: { color: C.muted, fontSize: 17, lineHeight: 24, flexShrink: 1 },
  // 書くときも枠は出さず、表示と同じ場所・同じ大きさの文字で、その場で書き足していく形
  memoInput: { alignSelf: 'stretch', textAlign: 'center', fontSize: 17, lineHeight: 24, color: C.fg, maxHeight: 120, paddingVertical: 4, paddingHorizontal: 0 },
  cap: { color: C.accent, fontSize: 12, fontWeight: '700' },
  big: { color: C.fg, fontSize: 18, fontWeight: '700', lineHeight: 26 },
  mid: { color: '#3a3a3c', fontSize: 15, lineHeight: 22 },
  notes: { flexGrow: 0, maxHeight: '34%', marginHorizontal: 16, borderRadius: 16, backgroundColor: C.bg },
  meter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 16 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.rec },
  stateText: { color: C.rec, fontSize: 14, fontWeight: '600' },
  time: { color: C.fg, fontSize: 64, fontWeight: '300', fontVariant: ['tabular-nums'] },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: WAVE_H },
  waveBar: { width: 5, borderRadius: 3, backgroundColor: '#3a3a3c' },
  moreWrap: { width: 70, alignItems: 'flex-end' },
  more: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: C.fg },
  sheetNote: { marginTop: 6, marginBottom: 8, fontSize: 14, lineHeight: 21, color: C.muted },
  danger: { marginTop: 8, height: 54, borderRadius: 14, backgroundColor: C.rec, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  btnWrap: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingHorizontal: 16 },
  side: { flex: 1, alignItems: 'center', paddingBottom: 22 },
  mainCol: { alignItems: 'center', gap: 6 },
  recDot: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.rec },
  pauseIcon: { flexDirection: 'row', gap: 8 },
  pauseBar: { width: 9, height: 28, borderRadius: 2, backgroundColor: C.rec },
  ring: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  btnLabel: { color: C.muted, fontSize: 13 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  box: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: C.chevron, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.accent, borderColor: C.accent },
  toggleText: { color: C.muted, fontSize: 14 },
});
