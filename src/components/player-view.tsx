import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { GestureDetector, type PanGesture } from 'react-native-gesture-handler';

import { ChapterBar } from './chapter-bar';
import { Icon, type IconName } from './icon';
import { Sheet } from './sheet';
import { LineList } from './line-list';
import { PopupMenu, type Anchor } from './popup-menu';
import { ConfirmDialog } from './dialog';
import { useScreenInsets } from './rec-bar';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Recording } from '@/data/types';
import { deleteRecordingFiles } from '@/lib/audio-files';
import { chapterAt, chapterSegments } from '@/lib/chapters';
import { topicLabel, useLoadedState } from '@/state/app-state';
import { recSub, recTitle, usePlayer } from '@/state/player';
import { fmtDur } from '@/state/recorder';

/** 再生画面の地の色。Podcast のように画面ぜんぶを同じ淡い色にする */
export const PLAYER_BG = '#f3efe6';
const RATES = [0.5, 0.75, 1, 1.25, 1.5];
const BTN_EDGE = '#e2d9c4';

// 再生画面の中身（design/prototypes/chapter-variants.html で決めた形）。どの録音でも同じ画面で、違うのはチャプターの有無だけ（レッスン録音にだけある）。
// 上から：白いカード（しおりとチャプターの切り替わりを歌詞のように流す）／日付・速さ・削除／トピックの選択肢と区切りを消す／帯／再生の操作／しおり・区切る・一覧
// 押すものは全部下半分（親指が届くところ）。画面としては開かず、ミニプレーヤーから広がる層（player-sheet.tsx）の中に出す
// gesture：上（つまみとカード）を下に引くと閉じる
export function PlayerView({ onClose, onGone, gesture }: { onClose: () => void; onGone: () => void; gesture: PanGesture }) {
  const { data, act } = useLoadedState();
  const p = usePlayer();
  const rec = data.recordings.find((r) => r.id === p.recId);
  // 録音が消えたら閉じる（削除したときなど）。再生バーには戻さない
  useEffect(() => {
    if (!rec) onGone();
  }, [rec, onGone]);
  if (!rec) return <View style={{ flex: 1, backgroundColor: PLAYER_BG }} />;
  return <PlayerBody rec={rec} act={act} onClose={onClose} gesture={gesture} />;
}

type Toast = { msg: string; undo?: () => void };

function PlayerBody({
  rec,
  act,
  gesture,
}: {
  rec: Recording;
  act: ReturnType<typeof useLoadedState>['act'];
  onClose: () => void;
  gesture: PanGesture;
}) {
  const { data } = useLoadedState();
  const p = usePlayer();
  const insets = useScreenInsets();
  const { height: winH } = useWindowDimensions();
  const lesson = rec.kind === 'lesson' ? data.lessons.find((l) => l.id === rec.lessonId) : undefined;
  const dur = p.duration || rec.duration;
  // 帯の丸を動かしている間は、その位置を「今」として見せる
  const [scrub, setScrub] = useState<number | null>(null);
  const pos = Math.min(scrub ?? p.position, dur);
  const [rateMenu, setRateMenu] = useState<Anchor | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const rateRef = useRef<ComponentRef<typeof Pressable>>(null);

  const label = (key: string | null) => {
    const tp = lesson?.topics.find((x) => x.key === key);
    return tp ? topicLabel(data, tp) : 'トピックなし';
  };

  // しおり：レッスン録音なら学んだことの行（時間付き）、ほかの録音ならその録音のしおり
  const marks = lesson
    ? lesson.learned.filter((n) => n.at != null).map((n) => ({ id: n.id, at: n.at as number, text: n.text }))
    : rec.marks.map((m) => ({ id: m.id, at: m.at, text: m.text }));
  marks.sort((a, b) => a.at - b.at);
  const current = [...marks].reverse().find((m) => m.at <= pos)?.id ?? null;

  // チャプター（レッスン録音だけ）。ほかの録音は全体で1つ
  const segs = lesson ? chapterSegments(lesson, dur) : [{ from: 0, to: dur, topicKey: null }];
  const segIndex = Math.max(0, segs.findIndex((g, i) => pos >= g.from && (pos < g.to || i === segs.length - 1)));
  const seg = segs[segIndex];
  // 前・次の区切りへ飛ぶ。区間に入って3秒より後なら、まずその区間の頭へ（音楽アプリの「前の曲」と同じ）
  const prevChapter = () => p.seek(pos - seg.from > 3 ? seg.from : segs[Math.max(0, segIndex - 1)].from);
  const nextChapter = () => segIndex + 1 < segs.length && p.seek(segs[segIndex + 1].from);

  // 区切った・消した直後に出す「取り消す」
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (t: Toast) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };
  useEffect(() => () => void (toastTimer.current && clearTimeout(toastTimer.current)), []);

  // 区切りを今の位置に打つ。打った区間はトピックなし（勝手に戻らない。少し前に打ちたいときは15秒戻ってから打つ）
  const cut = () => {
    if (!lesson) return;
    const at = Math.floor(pos);
    if (segs.some((g) => Math.abs(g.from - at) < 3)) return showToast({ msg: 'すぐ近くに区切りがあります' });
    const { to, topicKey } = seg;
    act((db) => repo.setChapterTopic(db, lesson.id, at, to, null));
    showToast({ msg: `${fmtDur(at)} で区切りました`, undo: () => act((db) => repo.removeChapterCut(db, lesson.id, at, to, topicKey)) });
  };
  // 今のチャプターの始まりの区切りを消す（前のチャプターとつながる）
  const removeCut = () => {
    if (!lesson || segIndex === 0) return;
    const { from, to, topicKey } = seg;
    const prevKey = segs[segIndex - 1].topicKey;
    act((db) => repo.removeChapterCut(db, lesson.id, from, to, prevKey));
    showToast({ msg: `${fmtDur(from)} の区切りを消しました`, undo: () => act((db) => repo.setChapterTopic(db, lesson.id, from, to, topicKey)) });
  };
  const setTopic = (key: string | null) => lesson && act((db) => repo.setChapterTopic(db, lesson.id, seg.from, seg.to, key));

  // しおりを書く。押した時間で、キーボードの上に入力欄を出す。名前を書かなければ「しおり 1」「しおり 2」…
  const [typing, setTyping] = useState<{ at: number } | null>(null);
  const [input, setInput] = useState('');
  const addMark = () => {
    if (!typing) return;
    const { at } = typing;
    const v = input.trim();
    const n = (lesson ? lesson.learned.filter((x) => x.bookmark).length : rec.marks.filter((x) => x.bookmark).length) + 1;
    const text = v || `しおり ${n}`;
    if (lesson) act((db) => repo.addLessonMark(db, lesson.id, chapterAt(lesson, at), text, at, !v));
    else act((db) => repo.addRecMark(db, rec.id, text, at, !v));
    setInput('');
    setTyping(null);
  };
  const editMark = (id: string, text: string) =>
    act((db) => (lesson ? repo.updateLine(db, id, text) : repo.updateRecMark(db, id, text)));
  const deleteMark = (id: string) => act((db) => (lesson ? repo.deleteLine(db, id) : repo.deleteRecMark(db, id)));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: PLAYER_BG }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* 上（つまみとカード）のどこを下に引いても閉じる */}
      <GestureDetector gesture={gesture}>
        <View style={[styles.upper, { paddingTop: insets.top }]}>
          <View style={styles.grip} />
          <MarkCard
            items={[
              ...(lesson ? segs.map((g, i) => ({ kind: 'chap' as const, key: `c${g.from}`, at: g.from, i, topicKey: g.topicKey })) : []),
              ...marks.map((m) => ({ kind: 'mark' as const, key: m.id, at: m.at, text: m.text })),
            ]}
            pos={pos}
            segIndex={segIndex}
            tag={lesson ? label(seg.topicKey) : recSub(data, rec, pos)}
            tagNone={!!lesson && seg.topicKey == null}
            range={lesson ? `${fmtDur(seg.from)}〜${fmtDur(seg.to)}` : ''}
            label={label}
            onSeek={(t) => p.seek(t)}
          />
        </View>
      </GestureDetector>

      <View style={styles.player}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {recTitle(data, rec)}
          </Text>
          {/* 再生の速さ：いつも出しておき、押すと一覧から選ぶ（画面の下の方なので上に開く） */}
          <Pressable
            ref={rateRef}
            onPress={() => rateRef.current?.measureInWindow((x, y) => setRateMenu({ bottom: winH - y + 6, right: 18 }))}
            style={({ pressed }) => [styles.pillBtn, pressed && { opacity: 0.6 }]}
            hitSlop={6}
            accessibilityLabel={`再生の速さ ${p.rate}倍`}>
            <Text style={[styles.rateText, p.rate !== 1 && { color: C.accentDark }]}>{p.rate}×</Text>
          </Pressable>
          <Pressable onPress={() => setConfirmDelete(true)} style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.6 }]} hitSlop={6} accessibilityLabel="録音を削除">
            <Icon name="trash" size={14} color={C.fg} />
          </Pressable>
        </View>

        {lesson && (
          <TopicChoices
            keys={[null, ...lesson.topics.map((t) => t.key as string)]}
            current={seg.topicKey}
            segKey={`${segIndex}:${seg.from}`}
            label={label}
            onPick={setTopic}
            canRemove={segIndex > 0}
            onRemove={removeCut}
          />
        )}

        <View style={{ marginTop: 6 }}>
          <ChapterBar segs={segs} dur={dur} pos={pos} marks={marks.map((m) => m.at)} onScrub={setScrub} onSeek={(t) => p.seek(t)} />
        </View>
        <View style={styles.ends}>
          <Text style={styles.endText}>{fmtDur(pos)}</Text>
          <Text style={styles.endText}>−{fmtDur(Math.max(0, dur - pos))}</Text>
        </View>

        <View style={styles.ctl}>
          {lesson && (
            <Pressable onPress={prevChapter} hitSlop={8} accessibilityLabel="前の区切りへ">
              <Icon name="prevChapter" size={18} color={C.fg} />
            </Pressable>
          )}
          <Pressable onPress={() => p.skip(-15)} hitSlop={8} accessibilityLabel="15秒戻る">
            <Icon name="back15" size={28} color={C.fg} />
          </Pressable>
          {/* いちばん目立つのは再生ボタン。丸で囲まず、大きな ▶ だけ（Podcast と同じ） */}
          <Pressable onPress={() => (p.playing ? p.toggle() : p.play(rec))} style={styles.pp} hitSlop={6} accessibilityLabel={p.playing ? '一時停止' : '再生'}>
            <Icon name={p.playing ? 'pause' : 'play'} size={44} color={C.fg} />
          </Pressable>
          <Pressable onPress={() => p.skip(15)} hitSlop={8} accessibilityLabel="15秒進む">
            <Icon name="fwd15" size={28} color={C.fg} />
          </Pressable>
          {lesson && (
            <Pressable onPress={nextChapter} hitSlop={8} disabled={segIndex + 1 >= segs.length} accessibilityLabel="次の区切りへ">
              <Icon name="nextChapter" size={18} color={segIndex + 1 >= segs.length ? '#c7c1b4' : C.fg} />
            </Pressable>
          )}
        </View>
      </View>

      {/* いちばん下：Podcast のアイコンの段と同じ場所に、しおり・区切る・一覧。しおりを押すと、キーボードの上に入力欄 */}
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {typing ? (
          <View style={styles.typeRow}>
            <Text style={styles.typeAt}>{fmtDur(typing.at)}</Text>
            <TextInput
              value={input}
              onChangeText={setInput}
              autoFocus
              placeholder="しおりの名前（なくてもいい）"
              placeholderTextColor={C.muted}
              style={styles.input}
              returnKeyType="done"
              onSubmitEditing={addMark}
              accessibilityLabel="しおりの名前"
            />
            <Pressable onPress={() => setTyping(null)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.cancelText}>やめる</Text>
            </Pressable>
            <Pressable onPress={addMark} style={({ pressed }) => [styles.send, pressed && styles.sendPressed]} accessibilityRole="button" accessibilityLabel="しおりを足す">
              <Icon name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        ) : (
          <View style={styles.tools}>
            <Tool icon="bookmark" text="しおり" onPress={() => setTyping({ at: Math.floor(pos) })} />
            {lesson && <Tool icon="cut" text="区切る" onPress={cut} />}
            <Tool icon="list" text="一覧" onPress={() => setListOpen(true)} />
          </View>
        )}
      </View>

      {toast && (
        <View style={[styles.toast, { top: insets.top + 14 }]}>
          <Text style={styles.toastText}>{toast.msg}</Text>
          {toast.undo && (
            <Pressable
              onPress={() => {
                toast.undo?.();
                setToast(null);
              }}
              hitSlop={8}>
              <Text style={styles.toastUndo}>取り消す</Text>
            </Pressable>
          )}
        </View>
      )}

      <PopupMenu
        visible={!!rateMenu}
        anchor={rateMenu}
        onClose={() => setRateMenu(null)}
        items={RATES.map((r) => ({ key: String(r), label: `${r}倍`, checked: p.rate === r, onPress: () => p.setRate(r) }))}
      />

      {/* 全部のしおり。チャプターごとに分けて並べ、ここで名前を書き直せる */}
      <Sheet visible={listOpen} onClose={() => setListOpen(false)}>
        <Text style={styles.sheetTitle}>しおり</Text>
        {marks.length === 0 && <Text style={styles.sheetNote}>しおりはまだありません。下の「しおり」から、今の時間に足せます</Text>}
        {segs.map((g, gi) => {
          const items = marks.filter((m) => m.at >= g.from && (m.at < g.to || gi === segs.length - 1));
          return (
            <View key={gi}>
              {lesson && (
                <View style={styles.chHead}>
                  <Text style={styles.chAt}>{fmtDur(g.from)}〜</Text>
                  <Text style={[styles.chName, g.topicKey == null && { color: C.muted }]} numberOfLines={1}>
                    {label(g.topicKey)}
                  </Text>
                </View>
              )}
              {lesson && items.length === 0 && <Text style={styles.chEmpty}>しおりなし</Text>}
              <LineList
                items={items}
                variant="bullet"
                canAdd={false}
                onAdd={() => {}}
                onEdit={editMark}
                onDelete={deleteMark}
                onAtPress={(at) => {
                  p.seek(at);
                  setListOpen(false);
                }}
                currentId={current}
              />
            </View>
          );
        })}
      </Sheet>

      {/* 消すと再生画面が閉じるので、確認が消えきってから消す */}
      <ConfirmDialog
        visible={confirmDelete}
        title={`「${recTitle(data, rec)}」の録音を削除`}
        message={
          lesson
            ? '元に戻せません。書いた行は残ります（録音の時間は外れます）。名前のないしおりは消えます。'
            : '元に戻せません。しおりも一緒に消えます。'
        }
        onConfirm={async () => {
          p.close();
          const file = await act((db) => repo.deleteRecording(db, rec.id));
          if (file) deleteRecordingFiles([file]);
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </KeyboardAvoidingView>
  );
}

function Tool({ icon, text, onPress }: { icon: IconName; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.5 }]} hitSlop={6} accessibilityRole="button" accessibilityLabel={text}>
      <Icon name={icon} size={20} color={C.accentDark} />
      <Text style={styles.toolText}>{text}</Text>
    </Pressable>
  );
}

type CardItem =
  | { kind: 'chap'; key: string; at: number; i: number; topicKey: string | null }
  | { kind: 'mark'; key: string; at: number; text: string };

// 白いカード。しおりとチャプターの切り替わりを時間の順に並べ、今の行がカードの真ん中に来るように送る（ミュージックの歌詞の形）。
// 切り替わりは、しおりとは別の書き方（線ではさんだ小さな見出し）。左上に今のトピックの札
function MarkCard({
  items,
  pos,
  segIndex,
  tag,
  tagNone,
  range,
  label,
  onSeek,
}: {
  items: CardItem[];
  pos: number;
  segIndex: number;
  tag: string;
  tagNone: boolean;
  range: string;
  label: (k: string | null) => string;
  onSeek: (t: number) => void;
}) {
  // 同じ秒なら、切り替わりを先に
  const sorted = [...items].sort((a, b) => a.at - b.at || (a.kind === 'chap' ? -1 : 1));
  let now = -1;
  sorted.forEach((it, k) => {
    if (it.at <= pos) now = k;
  });
  const nowKey = now >= 0 ? sorted[now].key : null;

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [boxH, setBoxH] = useState(0);
  const rowY = useRef<Record<string, { y: number; h: number }>>({});
  // 自分で動かしたあと 4 秒は追いかけない（読んでいるところが勝手に動かないように）
  const touchedAt = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    if (!nowKey || !boxH || Date.now() - touchedAt.current < 4000) return;
    const r = rowY.current[nowKey];
    if (!r) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, r.y + r.h / 2 - boxH / 2), animated: !first.current });
    first.current = false;
  }, [nowKey, boxH, sorted.length]);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={[styles.tag, tagNone && styles.tagNone]}>
          <Text style={[styles.tagText, tagNone && styles.tagTextNone]} numberOfLines={1}>
            {tag}
          </Text>
        </View>
        {!!range && <Text style={styles.range}>{range}</Text>}
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}>
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingVertical: boxH / 2, paddingHorizontal: 20, gap: 10 }}
          onScrollBeginDrag={() => (touchedAt.current = Date.now())}>
          {sorted.length === 0 && <Text style={styles.cardEmpty}>しおりはまだありません</Text>}
          {sorted.map((it, k) => {
            const onLayout = (e: { nativeEvent: { layout: { y: number; height: number } } }) =>
              (rowY.current[it.key] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height });
            if (it.kind === 'chap') {
              const st = it.i === segIndex ? 'cur' : it.i < segIndex ? 'gone' : 'next';
              const none = it.topicKey == null;
              const color = st === 'cur' ? (none ? C.muted : C.accentDark) : st === 'next' ? (none ? '#c7c7cc' : '#cdb985') : none ? '#c7c7cc' : C.accentDark;
              return (
                <Pressable key={it.key} onLayout={onLayout} onPress={() => onSeek(it.at)} style={[styles.chap, st === 'gone' && { opacity: 0.45 }]}>
                  <View style={styles.chapLine} />
                  <Text style={[styles.chapName, { color }]} numberOfLines={1}>
                    {label(it.topicKey)}
                  </Text>
                  <Text style={styles.chapAt}>{fmtDur(it.at)}〜</Text>
                  <View style={styles.chapLine} />
                </Pressable>
              );
            }
            const st = k === now ? 'now' : k < now ? 'gone' : 'next';
            return (
              <Pressable key={it.key} onLayout={onLayout} onPress={() => onSeek(it.at)}>
                <Text style={[styles.rowAt, st === 'now' && { color: C.accentDark }]}>{fmtDur(it.at)}</Text>
                <Text style={st === 'now' ? styles.rowNow : st === 'gone' ? styles.rowGone : styles.rowNext}>{it.text}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {/* 上下の端は薄く消す */}
        <Fade edge="top" />
        <Fade edge="bottom" />
      </View>
    </View>
  );
}

// 白へ少しずつ溶ける帯（グラデーションの代わりに、薄い白を何段か重ねる）
function Fade({ edge }: { edge: 'top' | 'bottom' }) {
  const steps = [0.92, 0.75, 0.55, 0.35, 0.18, 0.06];
  return (
    <View pointerEvents="none" style={[styles.fade, edge === 'top' ? { top: 0 } : { bottom: 0, flexDirection: 'column-reverse' }]}>
      {steps.map((o, i) => (
        <View key={i} style={{ height: 7, backgroundColor: `rgba(255,255,255,${o})` }} />
      ))}
    </View>
  );
}

// 帯のすぐ上の、今のチャプターのトピックの選択肢（文字だけ。選んでいるものは黒の太字と金の点）。右に「区切りを消す」
function TopicChoices({
  keys,
  current,
  segKey,
  label,
  onPick,
  canRemove,
  onRemove,
}: {
  keys: (string | null)[];
  current: string | null;
  segKey: string;
  label: (k: string | null) => string;
  onPick: (k: string | null) => void;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const xs = useRef<Record<string, { x: number; w: number }>>({});
  const [viewW, setViewW] = useState(0);
  const scrollX = useRef(0);
  // チャプターが変わったら、選んでいるものが見えていなければ見えるところまで送る
  useEffect(() => {
    const r = xs.current[current ?? '_none'];
    if (!r || !viewW) return;
    if (r.x < scrollX.current || r.x + r.w > scrollX.current + viewW) ref.current?.scrollTo({ x: Math.max(0, r.x - 4), animated: true });
  }, [segKey, current, viewW]);
  return (
    <View style={styles.choiceRow}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={styles.choices}
        onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
        onScroll={(e) => (scrollX.current = e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={64}>
        {keys.map((k) => {
          const on = current === k;
          return (
            <Pressable
              key={k ?? '_none'}
              onLayout={(e) => (xs.current[k ?? '_none'] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width })}
              onPress={() => onPick(k)}
              style={styles.choice}
              hitSlop={4}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}>
              <Text style={[styles.choiceText, on && styles.choiceOn]} numberOfLines={1}>
                {label(k)}
              </Text>
              <View style={[styles.dot, on && { backgroundColor: C.accent }]} />
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        onPress={onRemove}
        disabled={!canRemove}
        style={({ pressed }) => [styles.removeBtn, !canRemove && { opacity: 0.35 }, pressed && styles.removePressed]}
        accessibilityRole="button">
        <Text style={styles.removeText}>区切りを消す</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  upper: { flex: 1 },
  grip: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#cfc9bc', marginTop: 6 },

  card: {
    flex: 1,
    marginTop: 30,
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#503c14',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  tag: { flexShrink: 1, backgroundColor: '#f5e7bf', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5 },
  tagNone: { backgroundColor: '#ecebe8' },
  tagText: { fontSize: 14, fontWeight: '700', color: '#7a5a00' },
  tagTextNone: { color: '#636366' },
  range: { fontSize: 11, color: C.muted, fontVariant: ['tabular-nums'] },
  cardEmpty: { fontSize: 15, color: C.muted },
  fade: { position: 'absolute', left: 0, right: 0 },
  chap: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  chapLine: { flex: 1, height: StyleSheet.hairlineWidth * 2, backgroundColor: '#e6dfcf' },
  chapName: { fontSize: 12, fontWeight: '700', maxWidth: '60%' },
  chapAt: { fontSize: 10, color: C.muted, fontVariant: ['tabular-nums'] },
  rowAt: { fontSize: 11, color: C.muted, fontVariant: ['tabular-nums'] },
  rowNow: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: C.fg },
  rowGone: { fontSize: 14, lineHeight: 20, color: '#c7c1b4' },
  rowNext: { fontSize: 15, lineHeight: 22, color: C.muted },

  player: { paddingHorizontal: 18 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 12, color: C.muted },
  pillBtn: { height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.07)', justifyContent: 'center' },
  rateText: { fontSize: 13, fontWeight: '700', color: C.fg, fontVariant: ['tabular-nums'] },
  circleBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.07)', alignItems: 'center', justifyContent: 'center' },
  choiceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 4 },
  choices: { gap: 16, paddingRight: 8 },
  choice: { alignItems: 'center', gap: 3, maxWidth: 200 },
  choiceText: { fontSize: 15, color: '#aeaeb2' },
  choiceOn: { color: C.fg, fontWeight: '700' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  removeBtn: { height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: '#fff', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: BTN_EDGE },
  removePressed: { borderBottomWidth: 0, marginTop: 2 },
  removeText: { fontSize: 12, color: '#d70015' },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  endText: { color: C.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  ctl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 30, marginTop: 2 },
  pp: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },

  bottom: { paddingTop: 6, paddingHorizontal: 12 },
  tools: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 30 },
  tool: { alignItems: 'center', gap: 2, minWidth: 56 },
  toolText: { fontSize: 10, fontWeight: '600', color: C.accentDark },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  typeAt: { fontSize: 13, fontWeight: '700', color: C.accentDark, fontVariant: ['tabular-nums'], paddingLeft: 4 },
  input: { flex: 1, minWidth: 0, height: 38, borderRadius: 19, backgroundColor: '#fff', paddingHorizontal: 14, fontSize: 15, color: C.fg },
  cancelText: { fontSize: 14, color: C.muted },
  send: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: C.accentDark,
  },
  sendPressed: { borderBottomWidth: 0, marginTop: 3 },

  toast: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#2c2c2e',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  toastText: { color: '#fff', fontSize: 14, fontVariant: ['tabular-nums'] },
  toastUndo: { color: '#ffd65a', fontSize: 14, fontWeight: '700' },

  sheetTitle: { fontSize: 17, fontWeight: '700', color: C.fg, marginBottom: 4 },
  sheetNote: { marginTop: 6, fontSize: 14, lineHeight: 21, color: C.muted },
  chHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 2 },
  chAt: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  chName: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#48484a' },
  chEmpty: { paddingVertical: 4, fontSize: 13, color: C.chevron },
});
