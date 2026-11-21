// After connecting an account: open its mail with nothing to go back to (welcome, scan, pair).
import { router } from 'expo-router';

export function openMail() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/inbox');
}
