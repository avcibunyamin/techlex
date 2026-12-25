import type { AlertButton } from 'react-native';
import { webAlert } from './web-alert';

const log: string[] = [];
const browser = (answer: boolean) => ({
  alert: (text: string) => void log.push(`alert:${text}`),
  confirm: (text: string) => (log.push(`confirm:${text}`), answer),
});
const buttons: AlertButton[] = [
  { text: 'Vazgeç', style: 'cancel' },
  { text: 'Hesabı Sil', style: 'destructive', onPress: () => void log.push('deleted') },
];

webAlert(browser(true), 'Yakında', 'Henüz hazır değil');
webAlert(browser(false), 'Hesabı Sil', 'Emin misin?', buttons);
webAlert(browser(true), 'Hesabı Sil', 'Emin misin?', buttons);

const expected = ['alert:Yakında\n\nHenüz hazır değil', 'confirm:Hesabı Sil\n\nEmin misin?', 'confirm:Hesabı Sil\n\nEmin misin?', 'deleted'];
if (JSON.stringify(log) !== JSON.stringify(expected)) throw new Error(`web-alert: ${JSON.stringify(log)}`);
console.log('web-alert: 4 checks passed');
