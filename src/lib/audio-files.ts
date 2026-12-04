import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { silentWavUrl } from '@/db/seed';

// 録音のファイルは書類フォルダの recordings/ に置く。データベースにはファイル名だけを持つ
// （iOS ではアップデートなどでアプリの場所が変わることがあるため、フルパスを持たない）。
// Web はファイルを置けないので、録ったときの blob の URL をそのまま持つ（再読み込みで消える。確かめる用）

const DIR = 'recordings';

function dir() {
  const d = new Directory(Paths.document, DIR);
  if (!d.exists) d.create({ idempotent: true, intermediates: true });
  return d;
}

/** 録り終わったファイルを recordings/ へ移し、データベースに入れる名前を返す */
export async function keepRecording(tempUri: string, id: string): Promise<string> {
  if (Platform.OS === 'web') return tempUri;
  const src = new File(tempUri);
  const name = `${id}.${src.extension.replace(/^\./, '') || 'm4a'}`;
  await src.move(new File(dir(), name));
  return name;
}

/** 再生するときの URI */
export function recordingUri(file: string): string {
  // 開発用の見本データの録音（db/seed.ts）
  if (file.startsWith('seed:')) return silentWavUrl(Number(file.slice(5)));
  if (Platform.OS === 'web' || file.includes('://')) return file;
  return new File(Paths.document, DIR, file).uri;
}

/** 破棄した録音の、まだ移していない一時ファイルを消す */
export function deleteTempRecording(tempUri: string | null) {
  if (Platform.OS === 'web' || !tempUri) return;
  try {
    const file = new File(tempUri);
    if (file.exists) file.delete();
  } catch {
    // 見つからないファイルは気にしない
  }
}

export function deleteRecordingFiles(files: string[]) {
  if (Platform.OS === 'web') return;
  for (const f of files) {
    try {
      const file = new File(Paths.document, DIR, f);
      if (file.exists) file.delete();
    } catch {
      // 見つからないファイルは気にしない
    }
  }
}
