import type { ColorValue } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

// 再生・一時停止・停止の記号を、角を丸めた形で描く（再生画面の大きな ▶ と同じ形）。
// SF Symbols や文字の ▶ は角がとがっていて硬く見えたので、アプリ中の ▶ ‖ ■ をこれにそろえる。
// size は記号の外枠の大きさ（SF Symbols の size と同じくらいに見えるよう、余白を詰めて描く）

const PLAY = 'M8 6.2v11.6a1.2 1.2 0 0 0 1.8 1.03l9.4-5.8a1.2 1.2 0 0 0 0-2.06l-9.4-5.8A1.2 1.2 0 0 0 8 6.2z';

export function PlayGlyph({ size, color }: { size: number; color: ColorValue }) {
  return (
    <Svg width={size} height={size} viewBox="4 3.5 17 17">
      <Path d={PLAY} fill={color} stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
    </Svg>
  );
}

export function PauseGlyph({ size, color }: { size: number; color: ColorValue }) {
  return (
    <Svg width={size} height={size} viewBox="3.5 3.5 17 17">
      <Rect x={6} y={5} width={4.2} height={14} rx={1.6} fill={color} />
      <Rect x={13.8} y={5} width={4.2} height={14} rx={1.6} fill={color} />
    </Svg>
  );
}

export function StopGlyph({ size, color }: { size: number; color: ColorValue }) {
  return (
    <Svg width={size} height={size} viewBox="3.5 3.5 17 17">
      <Rect x={5.5} y={5.5} width={13} height={13} rx={3.2} fill={color} />
    </Svg>
  );
}
