// A round picture for a person or an account: their initials on a color of their own.
import { View } from 'react-native';
import { Check } from 'lucide-react-native';
import type { Address } from '@/api/types';
import { avatarColor, initials } from '@/lib/avatar';
import { useTheme } from '@/lib/theme';
import { font } from './tokens';
import { Txt } from './Txt';

export function Avatar({ person, size = 40, selected, color }: { person: Address | { name?: string; address?: string; email?: string } | null; size?: number; selected?: boolean; color?: string }) {
  const t = useTheme();
  const address = person ? ('address' in person && person.address ? person.address : 'email' in person && person.email ? person.email : '') : '';
  const who = person ? { name: person.name ?? '', address } : null;
  const bg = selected ? t.primary : (color ?? avatarColor(address || who?.name));
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {selected ? (
        <Check size={size * 0.5} color="#fff" strokeWidth={2.5} />
      ) : (
        <Txt allowFontScaling={false} style={{ color: '#fff', fontFamily: font.semibold, fontSize: size * 0.38, lineHeight: size * 0.5, letterSpacing: 0 }}>
          {initials(who)}
        </Txt>
      )}
    </View>
  );
}
