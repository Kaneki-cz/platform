import { Alert, type AlertButton } from 'react-native';

/** react-native-web's Alert.alert does nothing, so in the local web preview
 * every "Are you sure?" (submit exam, delete, sign out) silently went
 * nowhere. Web only: route it through the browser's own alert/confirm. */
export function installWebDialogs(): void {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = (buttons ?? []).filter((b) => b.style !== 'cancel');
    const cancel = (buttons ?? []).find((b) => b.style === 'cancel');
    if (!buttons || buttons.length <= 1) {
      window.alert(text);
      buttons?.[0]?.onPress?.();
      return;
    }
    if (window.confirm(text)) actions[actions.length - 1]?.onPress?.();
    else cancel?.onPress?.();
  };
}
