// Profil görseli seçme: galeriden ya da kameradan, kare kırpılır, 512 piksele küçültülüp JPEG (base64) olur.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type FotoKaynagi = 'galeri' | 'kamera';

// İzin verilmezse 'izin', vazgeçilirse null, başarılıysa base64 JPEG döner
export async function profilFotoSec(kaynak: FotoKaynagi): Promise<string | null | 'izin'> {
  const izin = kaynak === 'kamera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!izin.granted) return 'izin';
  const secenek: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
  const r = kaynak === 'kamera' ? await ImagePicker.launchCameraAsync(secenek) : await ImagePicker.launchImageLibraryAsync(secenek);
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  const ctx = ImageManipulator.manipulate(a.uri);
  if ((a.width ?? 0) > 512) ctx.resize({ width: 512 });
  const resim = await ctx.renderAsync();
  const sonuc = await resim.saveAsync({ format: SaveFormat.JPEG, compress: 0.72, base64: true });
  return sonuc.base64 ?? null;
}
