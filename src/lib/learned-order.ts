import type { Lesson, Line, Topic } from '@/data/types';
import { byTime } from '@/state/app-state';

// 学んだことの並べ方。ホームとレッスンページで同じものを使う（並びが画面ごとに食い違わないように）
// - time：時間順。録音の時間のある行を時間で並べ、同じトピックが続くところを1かたまりにする。
//   同じトピックでも、間に別のトピックが入れば別のかたまりに分ける。時間のない行は、そのトピックの最後のかたまりの後ろに足す
// - topic：トピックごと。トピックを足した順に並べ、中は時間順
// どちらも「トピックなし」だけのかたまりは、時間のある行がなければいちばん下に置く
export type LearnedOrder = 'time' | 'topic';

export type Block = {
  key: string;
  topic: Topic | null;
  lines: Line[];
  /** そのトピックのいちばん上のかたまり（日付の下のトピックを押したときに動く先） */
  first: boolean;
  /** そのトピックのいちばん下のかたまり（行を書き足す場所） */
  last: boolean;
};

const keyOf = (k: string | null) => k ?? '';

/**
 * empty：行のないトピックも見出しだけ出す（レッスンページ。書き足す場所として）。
 * トピックがひとつもないときは「トピックなし」を出す
 */
export function learnedBlocks(lesson: Lesson, order: LearnedOrder, { empty = false }: { empty?: boolean } = {}): Block[] {
  const topicOf = (k: string | null) => (k ? (lesson.topics.find((t) => t.key === k) ?? null) : null);
  // 消えたトピックを指す行は「トピックなし」として扱う
  const known = (k: string | null) => (k && lesson.topics.some((t) => t.key === k) ? k : null);
  const lines = lesson.learned.map((n) => ({ n, k: known(n.topicKey) }));
  const out: Omit<Block, 'first' | 'last'>[] = [];

  if (order === 'topic') {
    for (const t of [...lesson.topics, null]) {
      const k = t?.key ?? null;
      const ls = byTime(lines.filter((x) => x.k === k).map((x) => x.n));
      const show = ls.length > 0 || (empty && (t !== null || lesson.topics.length === 0));
      if (show) out.push({ key: keyOf(k), topic: t, lines: ls });
    }
  } else {
    const timed = lines.filter((x) => x.n.at != null).sort((a, b) => (a.n.at as number) - (b.n.at as number));
    const blocks: { k: string | null; lines: Line[] }[] = [];
    for (const x of timed) {
      const cur = blocks[blocks.length - 1];
      if (cur && cur.k === x.k) cur.lines.push(x.n);
      else blocks.push({ k: x.k, lines: [x.n] });
    }
    // 時間のない行：そのトピックの最後のかたまりの後ろへ。かたまりがなければ、後ろにトピックの順で（トピックなしは最後）
    const rest: { k: string | null; lines: Line[] }[] = [];
    for (const t of [...lesson.topics, null]) {
      const k = t?.key ?? null;
      const ls = lines.filter((x) => x.k === k && x.n.at == null).map((x) => x.n);
      const lastBlock = [...blocks].reverse().find((b) => b.k === k);
      if (lastBlock) lastBlock.lines.push(...ls);
      else if (ls.length > 0 || (empty && (t !== null || lesson.topics.length === 0))) rest.push({ k, lines: ls });
    }
    let i = 0;
    for (const b of [...blocks, ...rest]) out.push({ key: `${keyOf(b.k)}#${i++}`, topic: topicOf(b.k), lines: b.lines });
  }

  return out.map((b, i) => {
    const k = b.topic?.key ?? null;
    return {
      ...b,
      first: !out.slice(0, i).some((x) => (x.topic?.key ?? null) === k),
      last: !out.slice(i + 1).some((x) => (x.topic?.key ?? null) === k),
    };
  });
}

/** いま流れている行（時間のある行のうち、流れている位置より前でいちばん近いもの）。行ごとの ▶ を ❚❚ にするのは、この行だけ */
export function currentLineId(lesson: Lesson, pos: number): string | null {
  let best: Line | null = null;
  for (const n of lesson.learned) {
    if (n.at == null || n.at > pos + 0.3) continue;
    if (!best || (n.at as number) >= (best.at as number)) best = n;
  }
  return best?.id ?? null;
}

/** そのかたまりの始まりの時間（見出しの左に出す） */
export function blockStart(b: Block): number | undefined {
  const t = b.lines.find((n) => n.at != null)?.at;
  return t ?? undefined;
}
