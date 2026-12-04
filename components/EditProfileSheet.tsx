import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, PressableScale, Sheet, Avatar } from './ui';
import { Text } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { api, filePart } from '../services/api';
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
    setBusy(true);
    try {
      const form = new FormData();
      form.append('username', username.trim());
      form.append('bio', bio.trim());
      if (photo) form.append('avatar', filePart(photo, 'avatar.jpg'));
      const res = await api.upload('PATCH', '/api/profile/me', form);
      patchUser(res.data.user);
      toast.show('Profile updated', 'success');
      onSaved?.();
      onClose();
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Edit profile" footer={<Button title="Save changes" onPress={save} loading={busy} />}>
      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        <PressableScale onPress={async () => { const u = await choosePhoto({ square: true }); if (u) setPhoto(u); }}>
          <Avatar uri={photo || user?.photoUrl} name={user?.username} size={92} ring />
        </PressableScale>
        <Text style={{ color: colors.gold, fontWeight: '700', marginTop: 10 }}>Change photo</Text>
      </View>
      <Field label="Username" icon="at-outline" value={username} onChangeText={setUsername} autoCapitalize="none" maxLength={30} />
      <Field label="Bio" value={bio} onChangeText={setBio} multiline maxLength={300} placeholder="Tell players what you play and how you roll." />
    </Sheet>
  );
}
