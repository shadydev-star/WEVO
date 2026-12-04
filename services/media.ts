import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** Opens the gallery (or camera) and returns a local image uri, or null if cancelled. */
export async function pickImage(opts: { camera?: boolean; square?: boolean } = {}): Promise<string | null> {
  try {
    if (Platform.OS !== 'web') {
      const perm = opts.camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', `Allow ${opts.camera ? 'camera' : 'photo'} access in your device settings to continue.`);
        return null;
      }
    }
    const launch = opts.camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const res = await launch({
      mediaTypes: ['images'],
      allowsEditing: !!opts.square,
      aspect: opts.square ? [1, 1] : undefined,
      quality: 0.75,
    });
    if (res.canceled || !res.assets?.length) return null;
    return res.assets[0].uri;
  } catch {
    return null;
  }
}

/** Ask where the photo comes from (camera / gallery). */
export function choosePhoto(opts: { square?: boolean } = {}): Promise<string | null> {
  if (Platform.OS === 'web') return pickImage(opts);
  return new Promise((resolve) => {
    Alert.alert('Add a photo', undefined, [
      { text: 'Take photo', onPress: () => pickImage({ ...opts, camera: true }).then(resolve) },
      { text: 'Choose from gallery', onPress: () => pickImage(opts).then(resolve) },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}
