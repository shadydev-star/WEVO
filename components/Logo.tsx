import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Polygon } from 'react-native-svg';

// W mark traced from the brand artwork (viewBox in artwork coordinates)
const LEFT = '150,365 293,365 435,528 383,511 441,583 479,540 532,608 447,717 375,640 330,577';
const RIGHT = '427,347 440,347 500,408 527,421 560,421 590,400 640,347 655,345 655,447 591,520 640,583 703,511 649,528 792,364 940,364 640,718 630,703 427,447';

interface Props {
  /** Rendered width in px (height follows the artwork's aspect ratio). */
  size?: number;
  glow?: boolean;
  /** Use a flat colour instead of the white→violet gradient. */
  tint?: string;
}

export default function Logo({ size = 120, glow = true, tint }: Props) {
  const h = (size * 440) / 860;
  return (
    <Svg width={size} height={h} viewBox="110 310 860 440">
      <Defs>
        <LinearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F7F3FF" />
          <Stop offset="0.55" stopColor="#C4B5FD" />
          <Stop offset="1" stopColor="#7C3AED" />
        </LinearGradient>
      </Defs>
      {glow &&
        [34, 20, 9].map((w, i) => (
          <React.Fragment key={w}>
            <Polygon points={LEFT} fill="none" stroke="#8B5CF6" strokeOpacity={0.07 + i * 0.07} strokeWidth={w} strokeLinejoin="round" />
            <Polygon points={RIGHT} fill="none" stroke="#8B5CF6" strokeOpacity={0.07 + i * 0.07} strokeWidth={w} strokeLinejoin="round" />
          </React.Fragment>
        ))}
      <Polygon points={LEFT} fill={tint || 'url(#wg)'} />
      <Polygon points={RIGHT} fill={tint || 'url(#wg)'} />
    </Svg>
  );
}
