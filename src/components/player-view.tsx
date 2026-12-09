import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { GestureDetector, type PanGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Icon } from './icon';
import { Sheet } from './sheet';
import { LineList } from './line-list';
import { PopupMenu, type Anchor } from './popup-menu';
import { ConfirmDialog } from './dialog';
import { RecEditDialog } from './rec-edit-dialog';
import { useScreenInsets } from './rec-bar';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Recording } from '@/data/types';
import { deleteRecordingFiles } from '@/lib/audio-files';
import { chapterAt, chapterSegments } from '@/lib/chapters';
import { colorOf, topicColors } from '@/lib/topic-color';
import { topicLabel, useLoadedState } from '@/state/app-state';
import { recSub, recTitle, usePlayer } from '@/state/player';
import { fmtDur } from '@/state/recorder';

/** 再生画面の地の色。Podcast のように画面ぜんぶを同じ淡い色にする */
export const PLAYER_BG = '#eef1f5';
const RATES = [0.5, 0.75, 1, 1.25, 1.5];
const BTN_EDGE = '#d5dbe4';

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
  const [editing, setEditing] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const rateRef = useRef<ComponentRef<typeof Pressable>>(null);

  // トピックの色（レッスン録音だけ。レッスンページと同じ色）
  const colors = lesson ? topicColors(lesson.topics) : null;
  const tint = (key: string | null) => (colors ? colorOf(colors, key) : undefined);
  const label = (key: string | null) => {
    const tp = lesson?.topics.find((x) => x.key === key);
    return tp ? topicLabel(data, tp) : 'トピックなし';
  };

  // しおり：レッスン録音なら学んだことの行（時間付き）、ほかの録音ならその録音のしおり
  const marks: { id: string; at: number; text: string; topicKey: string | null }[] = lesson
    ? lesson.learned.filter((n) => n.at != null).map((n) => ({ id: n.id, at: n.at as number, text: n.text, topicKey: n.topicKey }))
    : rec.marks.map((m) => ({ id: m.id, at: m.at, text: m.text, topicKey: null }));
  marks.sort((a, b) => a.at - b.at);
  const current = [...marks].reverse().find((m) => m.at <= pos)?.id ?? null;
  // 一覧の分け方：レッスン録音はトピックの順（トピックなしは最後）、ほかの録音は1つ。しおりのないトピックは出さない
  const listGroups = (lesson ? [...lesson.topics.map((t) => t.key), null] : [null])
    .map((key) => ({ key, items: marks.filter((m) => !lesson || (lesson.topics.some((t) => t.key === m.topicKey) ? m.topicKey : null) === key) }))
    .filter((g) => g.items.length > 0);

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
        <View style={{ flex: 1, paddingTop: insets.top }}>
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
            tagColor={tint(seg.topicKey)}
            range={lesson ? `${fmtDur(seg.from)}〜${fmtDur(seg.to)}` : ''}
            label={label}
            onSeek={(t) => p.seek(t)}
          />
        </View>
      </GestureDetector>

      <View style={styles.player}>
        <View>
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
            {/* 個人練・曲の録音は、曲・どのレッスンの後か・メモを直せる（曲違いのまま録ったときのため）。レッスン録音はレッスンそのものの記録なので直さない */}
            {rec.kind !== 'lesson' && (
              <Pressable onPress={() => setEditing(true)} style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.6 }]} hitSlop={6} accessibilityLabel="録音を直す">
                <Icon name="pen" size={14} color={C.fg} />
              </Pressable>
            )}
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
            <SegBar segs={segs} colors={lesson ? segs.map((g) => tint(g.topicKey) as string) : undefined} dur={dur} pos={pos} cur={segIndex} onScrub={setScrub} onSeek={(t) => p.seek(t)} />
          </View>
          <View style={styles.ends}>
            <Text style={styles.endText}>{fmtDur(pos)}</Text>
            <Text style={styles.endText}>−{fmtDur(Math.max(0, dur - pos))}</Text>
          </View>
        </View>

        <View style={styles.ctl}>
          {lesson && (
            <Pressable onPress={prevChapter} hitSlop={8} accessibilityLabel="前の区切りへ">
              <SkipEnd dir="prev" color={C.fg} />
            </Pressable>
          )}
          <Pressable onPress={() => p.skip(-15)} hitSlop={8} accessibilityLabel="15秒戻る">
            <Text style={styles.skip}>↺15</Text>
          </Pressable>
          {/* いちばん目立つのは再生ボタン。丸で囲まず、大きな ▶ だけ（Podcast と同じ） */}
          <Pressable onPress={() => (p.playing ? p.toggle() : p.play(rec))} style={styles.pp} hitSlop={6} accessibilityLabel={p.playing ? '一時停止' : '再生'}>
            <PlayIcon playing={p.playing} />
          </Pressable>
          <Pressable onPress={() => p.skip(15)} hitSlop={8} accessibilityLabel="15秒進む">
            <Text style={styles.skip}>15↻</Text>
          </Pressable>
          {lesson && (
            <Pressable onPress={nextChapter} hitSlop={8} disabled={segIndex + 1 >= segs.length} accessibilityLabel="次の区切りへ">
              <SkipEnd dir="next" color={segIndex + 1 >= segs.length ? '#b8bfca' : C.fg} />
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
            <Tool icon={<BookmarkIcon />} text="しおり" onPress={() => setTyping({ at: Math.floor(pos) })} />
            {lesson && <Tool icon={<Icon name="cut" size={20} color={C.accentDark} />} text="区切る" onPress={cut} />}
            <Tool icon={<ListIcon />} text="一覧" onPress={() => setListOpen(true)} />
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

      {/* 全部のしおり。ここで名前を書き直せる。レッスン録音は、レッスンページ・ホームの「トピック」の並びと同じく、行に付けたトピックごとに分ける
          （チャプターの区間で分けると、区切りを動かすたびに行の置き場所が変わり、レッスンページと食い違うため） */}
      <Sheet visible={listOpen} onClose={() => setListOpen(false)}>
        <Text style={styles.sheetTitle}>しおり</Text>
        {marks.length === 0 && <Text style={styles.sheetNote}>しおりはまだありません。下の「しおり」から、今の時間に足せます</Text>}
        {listGroups.map((g) => (
          <View key={g.key ?? 'none'}>
            {lesson && (
              <View style={styles.chHead}>
                <View style={[styles.sq, { backgroundColor: tint(g.key) }]} />
                <Text style={styles.chAt}>{fmtDur(g.items[0].at)}〜</Text>
                <Text style={[styles.chName, g.key == null && { color: C.muted }]} numberOfLines={1}>
                  {label(g.key)}
                </Text>
              </View>
            )}
            <LineList
              items={g.items}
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
        ))}
      </Sheet>

      {rec.kind !== 'lesson' && <RecEditDialog rec={rec} visible={editing} onClose={() => setEditing(false)} />}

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

// 再生・一時停止。角を丸めた ▶ と ‖ を大きく（画面でいちばん目立つもの）
function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <Svg width={58} height={58} viewBox="0 0 24 24">
      {playing ? (
        <>
          <Rect x={6} y={5} width={4.2} height={14} rx={1.6} fill={C.fg} />
          <Rect x={13.8} y={5} width={4.2} height={14} rx={1.6} fill={C.fg} />
        </>
      ) : (
        <Path
          d="M8 6.2v11.6a1.2 1.2 0 0 0 1.8 1.03l9.4-5.8a1.2 1.2 0 0 0 0-2.06l-9.4-5.8A1.2 1.2 0 0 0 8 6.2z"
          fill={C.fg}
          stroke={C.fg}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}

const BookmarkIcon = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
    <Path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z" stroke={C.accentDark} strokeWidth={1.9} strokeLinejoin="round" />
  </Svg>
);
const ListIcon = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
    <Path d="M9 6h11M9 12h11M9 18h11" stroke={C.accentDark} strokeWidth={1.9} strokeLinecap="round" />
    <Circle cx={4.5} cy={6} r={1.3} fill={C.accentDark} />
    <Circle cx={4.5} cy={12} r={1.3} fill={C.accentDark} />
    <Circle cx={4.5} cy={18} r={1.3} fill={C.accentDark} />
  </Svg>
);
// 前・次の区切りへ（小さく。目立つのは再生ボタン）
function SkipEnd({ dir, color }: { dir: 'prev' | 'next'; color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" style={dir === 'next' && { transform: [{ scaleX: -1 }] }}>
      <Rect x={3} y={4} width={3.4} height={16} rx={1.4} fill={color} />
      <Path d="M20 5.6v12.8a1 1 0 0 1-1.55.83L9.2 13a1.2 1.2 0 0 1 0-2l9.25-6.23A1 1 0 0 1 20 5.6z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

// 帯：チャプターごとの区間。流したところは濃く、今の区間は紺の枠で囲む。押した位置・指でなぞった位置へ飛ぶ（離したときに飛ぶ）
function SegBar({
  segs,
  colors,
  dur,
  pos,
  cur,
  onScrub,
  onSeek,
}: {
  segs: { from: number; to: number }[];
  /** 区間ごとのトピックの色（レッスン録音） */
  colors?: string[];
  dur: number;
  pos: number;
  cur: number;
  onScrub: (t: number | null) => void;
  onSeek: (t: number) => void;
}) {
  const w = useRef(0);
  const at = (x: number) => Math.max(0, Math.min(dur, (x / (w.current || 1)) * dur));
  return (
    <View
      style={styles.barHit}
      onLayout={(e) => (w.current = e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => onScrub(at(e.nativeEvent.locationX))}
      onResponderMove={(e) => onScrub(at(e.nativeEvent.locationX))}
      onResponderRelease={(e) => {
        onSeek(at(e.nativeEvent.locationX));
        onScrub(null);
      }}
      onResponderTerminate={() => onScrub(null)}
      accessibilityRole="adjustable"
      accessibilityLabel="再生位置">
      <View style={styles.track} pointerEvents="none">
        {segs.map((g, i) => (
          <View key={i} style={[styles.segBox, { flex: Math.max(g.to - g.from, 1) }, i === cur && styles.segSel]}>
            <View style={styles.seg}>
              {colors && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors[i], opacity: 0.3 }]} />}
              <View style={[styles.segFill, colors && { backgroundColor: colors[i] }, { width: `${Math.min(100, Math.max(0, ((pos - g.from) / Math.max(g.to - g.from, 1)) * 100))}%` }]} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Tool({ icon, text, onPress }: { icon: ReactNode; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.5 }]} hitSlop={6} accessibilityRole="button" accessibilityLabel={text}>
      <View style={styles.toolIcon}>{icon}</View>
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
  tagColor,
  range,
  label,
  onSeek,
}: {
  items: CardItem[];
  pos: number;
  segIndex: number;
  tag: string;
  tagNone: boolean;
  /** トピックの色の小さな四角（レッスン録音） */
  tagColor?: string;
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
  // 今の行の真ん中をカードの真ん中へ。行の高さは今の行になると変わる（大きな太字）ので、
  // 行の大きさが決まり直すたびにもう一度合わせる（先に合わせると、ずれたまま止まって下に寄る）
  const want = useRef({ key: nowKey, box: boxH });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const center = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const { key, box } = want.current;
      const r = key ? rowY.current[key] : undefined;
      if (!r || !box || Date.now() - touchedAt.current < 4000) return;
      scrollRef.current?.scrollTo({ y: Math.max(0, r.y + r.h / 2 - box / 2), animated: !first.current });
      first.current = false;
    }, 30);
  };
  useEffect(() => {
    want.current = { key: nowKey, box: boxH };
    center();
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={[styles.tag, tagNone && styles.tagNone]}>
          {tagColor && <View style={[styles.sq, { backgroundColor: tagColor }]} />}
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
            const onLayout = (e: { nativeEvent: { layout: { y: number; height: number } } }) => {
              const { y, height } = e.nativeEvent.layout;
              const old = rowY.current[it.key];
              rowY.current[it.key] = { y, h: height };
              if (!old || old.y !== y || old.h !== height) center();
            };
            if (it.kind === 'chap') {
              const st = it.i === segIndex ? 'cur' : it.i < segIndex ? 'gone' : 'next';
              const none = it.topicKey == null;
              const color = st === 'cur' ? (none ? C.muted : C.accentDark) : st === 'next' ? (none ? '#c7c7cc' : '#9aa6bb') : none ? '#c7c7cc' : C.accentDark;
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

// 上下の端を白へ溶かす（試作のマスクと同じく、カードの高さの 1/4 ずつ）
function Fade({ edge }: { edge: 'top' | 'bottom' }) {
  const id = `fade-${edge}`;
  return (
    <Svg pointerEvents="none" style={[styles.fade, edge === 'top' ? { top: 0 } : { bottom: 0 }]} width="100%" height="25%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity={edge === 'top' ? 1 : 0} />
          <Stop offset="1" stopColor="#fff" stopOpacity={edge === 'top' ? 0 : 1} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

// 帯のすぐ上の、今のチャプターのトピックの選択肢（文字だけ。選んでいるものは黒の太字と紺の点）。右に「区切りを消す」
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
  grip: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#c3c8d0', marginTop: 6 },

  card: {
    flex: 1,
    marginTop: 46,
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#1e2d4a',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  sq: { width: 9, height: 9, borderRadius: 3 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, backgroundColor: '#e6ecf5', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5 },
  tagNone: { backgroundColor: '#e8ebf0' },
  tagText: { fontSize: 15, fontWeight: '700', color: C.accent },
  tagTextNone: { color: '#636366' },
  range: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  cardEmpty: { fontSize: 17, color: C.muted },
  fade: { position: 'absolute', left: 0, right: 0, height: '25%' },
  chap: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  chapLine: { flex: 1, height: 1, backgroundColor: '#dfe3ea' },
  chapName: { fontSize: 13, fontWeight: '700', letterSpacing: 0.5, maxWidth: '60%' },
  chapAt: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  rowAt: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  rowNow: { fontSize: 22, lineHeight: 31, fontWeight: '700', color: C.fg },
  rowGone: { fontSize: 16, lineHeight: 22, color: '#b8bfca' },
  rowNext: { fontSize: 17, lineHeight: 24, color: C.muted },
  barHit: { paddingVertical: 8, marginTop: 2 },
  track: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  segBox: { borderRadius: 6, borderWidth: 2, borderColor: 'transparent', padding: 1 },
  segSel: { borderColor: C.accent },
  seg: { height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.12)', overflow: 'hidden' },
  segFill: { height: '100%', backgroundColor: '#3a3a3c' },
  skip: { fontSize: 15, fontWeight: '600', color: C.fg },

  player: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 11, color: C.muted },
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
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  endText: { color: C.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  ctl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 30, marginTop: 2 },
  pp: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center' },

  bottom: { paddingTop: 6, paddingHorizontal: 12 },
  // 横に広い画面でも、3つは真ん中に寄せて並べる（間が開きすぎないように）
  tools: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 30, alignSelf: 'center', width: '100%', maxWidth: 340 },
  tool: { alignItems: 'center', gap: 1, minWidth: 56 },
  toolIcon: { height: 24, alignItems: 'center', justifyContent: 'center' },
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
  toastUndo: { color: '#9ec0ff', fontSize: 14, fontWeight: '700' },

  sheetTitle: { fontSize: 17, fontWeight: '700', color: C.fg, marginBottom: 4 },
  sheetNote: { marginTop: 6, fontSize: 14, lineHeight: 21, color: C.muted },
  chHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 2 },
  chAt: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  chName: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#48484a' },
});
