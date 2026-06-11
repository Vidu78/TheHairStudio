import { Alert, Platform } from 'react-native';

export function useConfirm() {
  const confirm = (title, message) => {
    return new Promise((resolve) => {
      if (Platform.OS === 'web') {
        resolve(window.confirm(message || title));
      } else {
        Alert.alert(title, message, [
          { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Conferma', style: 'destructive', onPress: () => resolve(true) },
        ]);
      }
    });
  };
  return { confirm };
}
