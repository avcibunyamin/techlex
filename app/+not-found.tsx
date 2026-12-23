import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/lib/useTheme';

export default function NotFoundScreen() {
  const { colors: t, accent } = useTheme();
  const { t: tr } = useTranslation();

  return (
    <>
      <Stack.Screen options={{ title: tr('pageNotFound.title') }} />
      <View style={[styles.container, { backgroundColor: t.bg }]}>
        <Text style={[styles.title, { color: t.text }]}>{tr('pageNotFound.title')}</Text>
        <Link href="/" style={styles.link}>
          <Text style={[styles.linkText, { color: accent }]}>{tr('pageNotFound.goHome')}</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  link: {
    marginTop: 15,
    paddingVertical: 15,
  },
  linkText: {
    fontSize: 14,
  },
});
