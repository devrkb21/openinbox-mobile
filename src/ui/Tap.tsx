// Anything that can be pressed. It sinks a little under the finger and springs back, which makes
// the app feel like it answers the touch; rows use a highlight instead (scale={1}).
import type { ReactNode } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { haptics } from '@/lib/haptics';
import { motion } from './tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TapProps extends Omit<PressableProps, 'style' | 'children'> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  // How far it sinks: 1 for none.
  scale?: number;
  // A background while pressed, for rows.
  highlight?: string;
  // A light touch of the vibration motor on press.
  haptic?: boolean;
}

export function Tap({ children, style, scale = 0.96, highlight, haptic, onPressIn, onPressOut, onPress, disabled, ...rest }: TapProps) {
  const pressed = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.get() * (1 - scale) }],
    ...(highlight ? { backgroundColor: pressed.get() > 0.5 ? highlight : 'transparent' } : null),
  }));
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        pressed.set(withSpring(1, motion.press));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        pressed.set(withSpring(0, motion.press));
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (haptic) haptics.tap();
        onPress?.(e);
      }}
      style={[style, animated, disabled ? { opacity: 0.5 } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}
