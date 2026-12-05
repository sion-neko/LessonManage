import type { Lesson } from '@/data/types';

// チャプター：レッスン録音を、手で打った区切りで区間に分ける。
// 区切りは再生画面で打ち、区間ごとにトピックを付ける（付けていない区間は「トピックなし」）。
// いちばん初めの区間は 0 秒から。隣が同じトピックでもまとめない（打った区切りが勝手に消えたように見えないように）

type Point = { at: number; topicKey: string | null };

function points(l: Lesson): Point[] {
  const ps = [...l.chapterCuts].sort((a, b) => a.at - b.at).map((c) => ({ at: c.at, topicKey: c.topicKey }));
  if (!ps.length || ps[0].at > 0) ps.unshift({ at: 0, topicKey: null });
  return ps;
}

/** その時間のトピック（なければ null＝トピックなし） */
export function chapterAt(l: Lesson, t: number): string | null {
  let key: string | null = null;
  for (const p of points(l)) if (p.at <= t) key = p.topicKey;
  return key;
}

export type Segment = { from: number; to: number; topicKey: string | null };

/** 区間の一覧 */
export function chapterSegments(l: Lesson, duration: number): Segment[] {
  const ps = points(l).filter((p, i) => i === 0 || p.at < duration);
  return ps.map((p, i) => ({ from: p.at, to: i + 1 < ps.length ? ps[i + 1].at : duration, topicKey: p.topicKey }));
}

/** 録音ごとに決まった形の、見た目だけの波形（0〜1）。本物の音の形ではない */
export function fakeWave(id: string, n: number): number[] {
  let x = 0;
  for (const c of id) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out.push(0.25 + (x % 75) / 100);
  }
  return out;
}
