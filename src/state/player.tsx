import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { AppData, Recording } from '@/data/types';
import { recordingUri } from '@/lib/audio-files';
import { fmtDate } from '@/lib/date';
import { chapterAt } from '@/lib/chapters';
import { topicLabel } from './app-state';

// 再生はアプリに1本だけ。画面を移っても流れ続ける（ポッドキャストのミニプレーヤーと同じ）

type PlayerState = {
  /** 読み込んでいる録音の ID */
  recId: string | null;
  /** 再生バーを出すか。何かを流したときだけ出る（再生画面を開いただけでは出ない） */
  barShown: boolean;
  playing: boolean;
  position: number;
  duration: number;
  rate: number;
  /** 流さずに読み込む（再生画面を開くとき） */
  open: (r: Recording) => void;
  /** 読み込んで流す。at を渡すとその位置から */
  play: (r: Recording, at?: number) => void;
  toggle: () => void;
  seek: (t: number) => void;
  skip: (d: number) => void;
  setRate: (r: number) => void;
  /** 止めて再生バーを消す（×、下スワイプ、録音の削除） */
  close: () => void;
  /** 流していなくても再生バーを出す（再生画面を閉じたとき、バーへ縮めて戻すため） */
  showBar: () => void;
  /** 録音を始めるときに一時停止する。録音が終わるまで再生できなくする */
  pauseForRecording: () => void;
  /** 録音が終わった（また再生できる） */
  endRecording: () => void;
};

const Ctx = createContext<PlayerState | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(undefined, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [recId, setRecId] = useState<string | null>(null);
  const [barShown, setBarShown] = useState(false);
  const [rate, setRateState] = useState(1);
  const pendingSeek = useRef<number | null>(null);
  // 別の録音に差し替えて、まだ読み込み中か（前の録音の isLoaded=true が残っているあいだに位置を合わせないため）
  const loading = useRef(false);
  // 録音中は再生しない（再生すると音声モードが録音不可になり、録音が切れる）
  const recording = useRef(false);

  const load = useCallback(
    (r: Recording) => {
      if (recId === r.id) return;
      loading.current = true;
      pendingSeek.current = null;
      player.replace({ uri: recordingUri(r.file) });
      player.setPlaybackRate(rate, 'high');
      setRecId(r.id);
    },
    [player, rate, recId],
  );

  // 速さを変えても音の高さが変わらないように（録音を差し替えるたびに付け直す）
  useEffect(() => {
    // expo-audio はこのプロパティでしか設定できない（useAudioPlayer の options にない）ので、不変ルールを外す
    // eslint-disable-next-line react-hooks/immutability
    player.shouldCorrectPitch = true;
  }, [player, recId]);

  // 読み込みが終わってから位置を合わせる。差し替えでは isLoaded が false を通らないことがあるので、長さが変わったのも合図にする
  const applyPending = useCallback(() => {
    loading.current = false;
    if (pendingSeek.current != null) {
      player.seekTo(pendingSeek.current);
      pendingSeek.current = null;
    }
  }, [player]);
  useEffect(() => {
    if (loading.current && status.isLoaded && status.duration > 0) applyPending();
  }, [status.isLoaded, status.duration, applyPending]);
  // 長さがたまたま同じで合図が来なかったときのため、少し待っても合わせる
  useEffect(() => {
    if (!recId) return;
    const t = setTimeout(() => {
      if (loading.current) applyPending();
    }, 1500);
    return () => clearTimeout(t);
  }, [recId, applyPending]);

  // 最後まで流れたら頭に戻して止める
  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      player.seekTo(0);
    }
  }, [status.didJustFinish, player]);

  // 再生バーの下スワイプが最初に受け取ったものを使い続けるので、変わらない関数にしておく
  const close = useCallback(() => {
    player.pause();
    setBarShown(false);
  }, [player]);

  const value = useMemo<PlayerState>(() => {
    const seekTo = (t: number) => {
      if (status.isLoaded && !loading.current) player.seekTo(Math.max(0, t));
      else pendingSeek.current = Math.max(0, t);
    };
    return {
      recId,
      barShown,
      playing: status.playing,
      position: status.currentTime,
      duration: status.duration,
      rate,
      open: (r) => load(r),
      play: (r, at) => {
        if (recording.current) return;
        const fresh = recId !== r.id;
        load(r);
        // 画面を消しても流し続ける（練習しながら聞き返すため）
        setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: true }).catch(() => {});
        if (at != null) {
          if (fresh) pendingSeek.current = at;
          else seekTo(at);
        }
        player.play();
        setBarShown(true);
      },
      toggle: () => {
        if (status.playing) player.pause();
        else if (!recording.current) {
          player.play();
          setBarShown(true);
        }
      },
      seek: seekTo,
      skip: (d) => seekTo(Math.min(status.duration || Infinity, status.currentTime + d)),
      setRate: (v) => {
        setRateState(v);
        player.setPlaybackRate(v, 'high');
      },
      close,
      showBar: () => setBarShown(true),
      pauseForRecording: () => {
        recording.current = true;
        player.pause();
      },
      endRecording: () => {
        recording.current = false;
      },
    };
  }, [recId, barShown, status.playing, status.currentTime, status.duration, status.isLoaded, rate, load, player, close]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error('PlayerProvider の外で usePlayer が呼ばれた');
  return v;
}

/** 録音の名前（例：11/16のレッスン、11/16のレッスン後の個人練） */
export function recTitle(data: AppData, r: Recording): string {
  const lesson = r.lessonId ? data.lessons.find((l) => l.id === r.lessonId) : undefined;
  const md = (ymd: string) => fmtDate(ymd).replace(/（.）/, '');
  if (r.kind === 'lesson') return lesson ? `${md(lesson.date)}のレッスン` : 'レッスンの録音';
  if (r.kind === 'practice') return lesson ? `${md(lesson.date)}のレッスン後の個人練` : `${md(r.date)}の個人練`;
  return `${md(r.date)}の曲の録音`;
}

/** 名前の下に出すもの：レッスン録音なら今のトピック（チャプター）、ほかは曲名 */
export function recSub(data: AppData, r: Recording, t: number): string {
  if (r.kind === 'lesson') {
    const lesson = data.lessons.find((l) => l.id === r.lessonId);
    if (!lesson) return '';
    const key = chapterAt(lesson, t);
    const tp = lesson.topics.find((x) => x.key === key);
    return tp ? topicLabel(data, tp) : 'トピックなし';
  }
  const song = r.songId ? data.songs.find((s) => s.id === r.songId) : undefined;
  return song ? song.title : '曲なし';
}
