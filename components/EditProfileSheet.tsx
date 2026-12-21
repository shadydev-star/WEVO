import React, { useEffect, useState } from 'react';
import { View, Text, Platform } from 'react-native';
import { Button, Field, PressableScale, Sheet, Avatar } from './ui';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { api, filePart, ApiError } from '../services/api';
import { choosePhoto } from '../services/media';
import { useToast } from './Toast';

export default function EditProfileSheet({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved?: () => void }) {
  const { colors } = useTheme();
  const { user, patchUser } = useAuth();
  const toast = useToast();
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible && user) { setUsername(user.username); setBio(user.bio || ''); setPhoto(null); }
  }, [visible, user]);

  const save = async () => {
    const cleanUsername = username.trim();
    if (cleanUsername.length < 3) return toast.show('Username must be at least 3 characters.', 'error');

    setBusy(true);
    try {
      const form = new FormData();
      form.append('username', cleanUsername);
      form.append('bio', bio.trim());

      if (photo) {
        console.log('[EditProfile] uploading photo:', photo.slice(0, 80), '| platform:', Platform.OS);
        // File (Blob) part + explicit filename so the server gets "avatar.jpg".
        form.append('avatar', filePart(photo, 'avatar.jpg', 'image/jpeg'), 'avatar.jpg');
      }

      // POST (not PATCH) — RN fetch + FormData is unreliable with PATCH.
      const res = await api.upload('POST', '/api/profile/me', form);
      patchUser(res.data.user);
      toast.show('Profile updated', 'success');
      onSaved?.();
      onClose();
    } catch (e: any) {
      console.log('[EditProfile] save failed:', e?.name, '| status:', e?.status, '| code:', e?.code, '| message:', e?.message);
      const msg =
        e instanceof ApiError && e.isTimeout ? 'Upload timed out — check your connection.'
        : e instanceof ApiError && e.isNetworkError ? 'Can’t reach the server. Is the backend running?'
        : e?.message || 'Could not update profile.';
      toast.show(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Edit profile" footer={<Button title="Save changes" onPress={save} loading={busy} />}>
      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        <PressableScale onPress={async () => {
          const u = await choosePhoto({ square: true });
          if (u) {
            console.log('[EditProfile] picked photo uri:', u.slice(0, 100));
            setPhoto(u);
          }
        }}>
          <Avatar uri={photo || user?.photoUrl} name={user?.username} size={92} ring />
        </PressableScale>
        <Text style={{ color: colors.gold, fontWeight: '700', marginTop: 10 }}>Change photo</Text>
      </View>
      <Field label="Username" icon="at-outline" value={username} onChangeText={setUsername} autoCapitalize="none" maxLength={30} />
      <Field label="Bio" value={bio} onChangeText={setBio} multiline maxLength={300} placeholder="Tell players what you play and how you roll." />
    </Sheet>
  );
}