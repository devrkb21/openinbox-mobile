// The OpenInbox mark, drawn as vectors so it stays sharp at any size. The shapes and the two brand
// colors are those of assets/brand/mark.svg; they are the same in light and dark mode.
import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const BRAND_TOP = '#6366f1';
const BRAND_BOTTOM = '#4338ca';
const BRAND_MARK = '#ffffff';

export function Logo({ size = 64 }: { size?: number }) {
  // Two logos on one web page must not share a gradient id.
  const id = `oi${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="OpenInbox" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BRAND_TOP} />
            <Stop offset="1" stopColor={BRAND_BOTTOM} />
          </LinearGradient>
        </Defs>
        <Rect width="64" height="64" rx="15" fill={`url(#${id})`} />
        <Path fill={BRAND_MARK} fillRule="evenodd" d="M39.5 19.93A16 16 0 1 0 39.5 44.07ZM38 32a9 9 0 1 0-18 0 9 9 0 1 0 18 0Z" />
        <Rect x="41" y="16" width="10" height="32" rx="5" fill={BRAND_MARK} />
      </Svg>
    </View>
  );
}
