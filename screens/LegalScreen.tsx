import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { IconButton } from '../components/ui';
import { Type } from '../styles/tokens';

const TERMS = `WEVO — Terms of Service

Last updated: 2026

1. Eligibility
You must be 18 or older to use WEVO. By creating an account you confirm that you meet this requirement.

2. Accounts
You are responsible for keeping your login credentials and transaction PIN secure. You agree to provide accurate information and to use the platform in good faith.

3. Coins and stakes
Coins are used to enter matches, tips, transfers and optional premium features. Coins have no cash value until withdrawn through the supported payout flow. Stakes on matches are locked in escrow and are settled only after a moderator verifies the result or a dispute is resolved.

4. Fair play
Cheating, submitting fake or reused screenshots, colluding to manipulate results, or abusing another player will result in account suspension and forfeiture of associated coins.

5. Moderation
Disputes are reviewed by moderators. Decisions are final and are recorded in our audit log.

6. Withdrawals
Withdrawals are subject to identity checks and applicable regulations. Fees may apply.

7. Changes
We may update these terms. Continued use of the app after changes are posted means you accept the updated terms.

8. Contact
support@wevo.app`;

const PRIVACY = `WEVO — Privacy Policy

Last updated: 2026

1. What we collect
Account details (username, email), profile information, game and transaction history, chat messages and screenshots you submit, and technical data such as device type and IP address.

2. How we use it
To operate your account, settle stakes and payouts, verify results and disputes, prevent fraud and abuse, and send service notifications.

3. Sharing
We share data with payment processors (Paystack) to complete deposits and payouts, with hosting and storage providers (Render, Cloudinary), and when required by law.

4. Retention
We keep transaction and moderation records for as long as necessary to comply with legal and audit requirements.

5. Your rights
You can request access, correction or deletion of your personal data by contacting support@wevo.app.

6. Security
Passwords are hashed, tokens expire, and transaction PINs are required for withdrawals and transfers.

7. Contact
support@wevo.app`;

export default function LegalScreen({ kind }: { kind: 'terms' | 'privacy' }) {
  const { colors } = useTheme();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const title = kind === 'terms' ? 'Terms of Service' : 'Privacy Policy';
  const body = kind === 'terms' ? TERMS : PRIVACY;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={[Type.title, { color: colors.textPrimary }]}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
        <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 22 }}>{body}</Text>
      </ScrollView>
    </View>
  );
}