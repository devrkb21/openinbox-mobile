// Text in the app's type scale and font. Every piece of text goes through this, so the font and
// sizes stay consistent: <Txt variant="headline">, <Txt variant="callout" color={t.muted}>.
import { Text, type TextProps } from 'react-native';
import { useTheme } from '@/lib/theme';
import { font, type, type TypeVariant, type Weight } from './tokens';

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  // Overrides the variant's weight.
  weight?: Weight;
  color?: string;
  align?: 'left' | 'center' | 'right';
}

export function Txt({ variant = 'body', weight, color, align, style, ...rest }: TxtProps) {
  const t = useTheme();
  return <Text {...rest} style={[type[variant], { color: color ?? t.text }, weight && { fontFamily: font[weight] }, align && { textAlign: align }, style]} />;
}
