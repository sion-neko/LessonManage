// 日本の祝日（国民の祝日に関する法律に沿って計算する。2020 年以降の形。春分・秋分は 1980〜2099 年の近似式）
// 一覧の曜日の色分けに使う。外の祝日データは使わない（端末の中だけで動かすため）

const cache = new Map<number, Set<string>>();

const key = (m: number, d: number) => `${m}-${d}`;

/** その月の第 n 月曜日の日にち */
function nthMonday(y: number, m: number, n: number) {
  const first = new Date(y, m - 1, 1).getDay();
  return 1 + ((8 - first) % 7) + (n - 1) * 7;
}

function holidaysOf(y: number): Set<string> {
  const hit = cache.get(y);
  if (hit) return hit;
  const h = new Set<string>();
  const add = (m: number, d: number) => h.add(key(m, d));
  add(1, 1); // 元日
  add(1, nthMonday(y, 1, 2)); // 成人の日
  add(2, 11); // 建国記念の日
  if (y >= 2020) add(2, 23); // 天皇誕生日
  add(3, Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4))); // 春分の日
  add(4, 29); // 昭和の日
  add(5, 3); // 憲法記念日
  add(5, 4); // みどりの日
  add(5, 5); // こどもの日
  // 海の日・スポーツの日・山の日（2020・2021 年は東京オリンピックで移動）
  if (y === 2020) [[7, 23], [7, 24], [8, 10]].forEach(([m, d]) => add(m, d));
  else if (y === 2021) [[7, 22], [7, 23], [8, 8]].forEach(([m, d]) => add(m, d));
  else {
    add(7, nthMonday(y, 7, 3));
    add(8, 11);
    add(10, nthMonday(y, 10, 2));
  }
  add(9, nthMonday(y, 9, 3)); // 敬老の日
  add(9, Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4))); // 秋分の日
  add(11, 3); // 文化の日
  add(11, 23); // 勤労感謝の日

  const isHol = (dt: Date) => h.has(key(dt.getMonth() + 1, dt.getDate()));
  const base = [...h].map((k) => {
    const [m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  });
  // 国民の休日：祝日にはさまれた平日（9 月に起きる）
  for (const dt of base) {
    const next = new Date(dt);
    next.setDate(next.getDate() + 1);
    const after = new Date(dt);
    after.setDate(after.getDate() + 2);
    if (!isHol(next) && next.getDay() !== 0 && isHol(after)) add(next.getMonth() + 1, next.getDate());
  }
  // 振替休日：祝日が日曜なら、そのあとの最初の祝日でない日
  for (const dt of base) {
    if (dt.getDay() !== 0) continue;
    const sub = new Date(dt);
    do sub.setDate(sub.getDate() + 1);
    while (isHol(sub));
    if (sub.getFullYear() === y) add(sub.getMonth() + 1, sub.getDate());
  }
  cache.set(y, h);
  return h;
}

export function isHoliday(date: Date) {
  return holidaysOf(date.getFullYear()).has(key(date.getMonth() + 1, date.getDate()));
}
