import type { Topic } from '@/data/types';

// トピック（曲・曲以外の言葉）ごとの色。録音の線の区間、学んだことの見出しの四角、しおりの点の縁に使う。
// 同じ曲・同じ言葉は、どのレッスンでも同じ色になるよう、曲の id・言葉から決める。
// 紺（ボタン）や赤（録音中）とぶつからない、少しくすませた色だけを使う（design/prototypes/look-5-navy.html）。
// 灰色は「トピックなし」だけに使う（灰色のトピックは押せない・消えているように見えるため）
const PALETTE = ['#3f8f7d', '#d9a03a', '#5b8cc9', '#c9705a', '#8a74b8', '#6f9f56', '#c46f97', '#3a9fb5'];

/** トピックなしの色 */
export const NO_TOPIC = '#b8bfca';

function hash(s: string): number {
  let x = 0;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x;
}

const prefer = (t: Topic) => hash(t.kind === 'song' ? `s:${t.songId}` : `w:${t.label.normalize('NFKC').toLowerCase()}`) % PALETTE.length;

/**
 * レッスンのトピックそれぞれの色（key → 色）。同じレッスンの中では同じ色が2つにならないよう、
 * 決まった色がもう使われていたら次の色にずらす（色が足りなくなったら重なる）
 */
export function topicColors(topics: Topic[]): Record<string, string> {
  const used = new Set<number>();
  const out: Record<string, string> = {};
  for (const t of topics) {
    let i = prefer(t);
    for (let n = 0; n < PALETTE.length && used.has(i); n++) i = (i + 1) % PALETTE.length;
    used.add(i);
    out[t.key] = PALETTE[i];
  }
  return out;
}

/** topicColors の結果から、トピックの key（null はトピックなし）の色 */
export const colorOf = (map: Record<string, string>, key: string | null) => (key ? (map[key] ?? NO_TOPIC) : NO_TOPIC);
