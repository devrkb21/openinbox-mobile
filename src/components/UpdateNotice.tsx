// A slim row saying a newer version of the app is out, with a button to the store. It can be put
// away; it comes back for the next version.
import { Linking, View } from 'react-native';
import { ArrowUpCircle, X } from 'lucide-react-native';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { STORE_URL, useUpdate } from '@/lib/update';
import { Button, Icon, IconButton, radius, space, Txt } from '@/ui';

export function UpdateNotice() {
  const t = useTheme();
  const version = useUpdate();
  const { settings, update } = useSettings();
  if (!version || settings.dismissedUpdate === version) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginBottom: space.sm, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: t.primarySoft }}>
      <Icon icon={ArrowUpCircle} size={20} color={t.primarySoftText} />
      <View style={{ flex: 1, paddingVertical: space.sm }}>
        <Txt variant="callout" weight="semibold" color={t.primarySoftText}>
          A new version is out
        </Txt>
        <Txt variant="caption" color={t.primarySoftText}>
          Version {version} of OpenInbox is ready to install.
        </Txt>
      </View>
      <Button title="Update" size="sm" onPress={() => void Linking.openURL(STORE_URL)} />
      <IconButton icon={X} label="Not now" size={18} color={t.primarySoftText} onPress={() => update({ dismissedUpdate: version })} />
    </View>
  );
}
