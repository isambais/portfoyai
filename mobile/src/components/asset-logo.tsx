// Varlık simgesi: döviz ve endekslerde yuvarlak ülke bayrağı, altın/gümüşte metal para, petrol ve kriptoda
// sade sembol, hisselerde şirket kodlu rozet (şirket logoları markalara ait olduğu için kullanılmaz).
import { t, YEREL } from '@/i18n';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop, SvgXml, Text as SvgText } from 'react-native-svg';

import { logoAdresi, useLogolar } from '@/api/logolar';
import { BAYRAK, type BayrakKodu } from '@/components/bayraklar';
import { Ikon, type IkonAdi } from '@/components/ikon';
import { colors, karanlik } from '@/theme';

type Tur = { tip: 'bayrak'; kod: BayrakKodu } | { tip: 'metal'; kod: 'Au' | 'Ag' } | { tip: 'ikon'; ikon: IkonAdi; bg: string; fg: string } | { tip: 'harf'; kod: string; bg: string; fg: string };

// Hisse rozetleri: koda göre sabit, yumuşak tonlar
const PALET: [string, string][] = karanlik
  ? [['#1E2A3A', '#8EC5FF'], ['#2A1E24', '#FF9DB8'], ['#1E2A24', '#7FD8A6'], ['#2A2618', '#F5C870'], ['#241E2E', '#C3A6FF'], ['#2A2019', '#FFB48A']]
  : [['#E8F1FC', '#1F5FAD'], ['#FCEBF0', '#B23A5E'], ['#E6F5EC', '#1D7A4B'], ['#FBF3DF', '#8A6512'], ['#EFEAFC', '#5B3FB8'], ['#FCEEE4', '#B4561C']];

function turBul(ad: string): Tur {
  const n = ad.toLocaleLowerCase(YEREL);
  if (/(türk lirası|^tl$|^try$|nakit|bist|xu100|xu030|borsa istanbul)/.test(n)) return { tip: 'bayrak', kod: 'tr' };
  if (/(usd|dolar|s&p|spx|nasdaq|abd)/.test(n)) return { tip: 'bayrak', kod: 'us' };
  if (/(eur|euro)/.test(n)) return { tip: 'bayrak', kod: 'eu' };
  if (/(altın|xau|gold)/.test(n)) return { tip: 'metal', kod: 'Au' };
  if (/(gümüş|xag|silver)/.test(n)) return { tip: 'metal', kod: 'Ag' };
  if (/(brent|petrol|emtia)/.test(n)) return { tip: 'ikon', ikon: 'flame', bg: karanlik ? '#2A2622' : '#F2EEE8', fg: karanlik ? '#E9C89A' : '#5C4630' };
  if (/(bitcoin|btc)/.test(n)) return { tip: 'ikon', ikon: 'logo-bitcoin', bg: '#F7931A', fg: '#FFFFFF' };
  if (/(ethereum|eth)/.test(n)) return { tip: 'ikon', ikon: 'logo-ethereum', bg: karanlik ? '#2B2D3A' : '#ECEEF6', fg: karanlik ? '#B7BDE8' : '#3C4177' };
  if (/(mevduat|fon)/.test(n)) return { tip: 'ikon', ikon: 'business-outline', bg: karanlik ? '#1F2530' : '#EEF1F5', fg: colors.text.primary };
  const kod = ad.replace(/\.IS$/i, '').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9]/g, '').slice(0, 5).toLocaleUpperCase(YEREL) || '•';
  const h = [...kod].reduce((t, c) => t + c.charCodeAt(0), 0);
  const [bg, fg] = PALET[h % PALET.length];
  return { tip: 'harf', kod, bg, fg };
}

// Eski çağrılar için (rozet rengi / kodu isteyen yerler)
export function logoFor(name: string): { kod: string; bg: string; fg: string } {
  const t = turBul(name);
  if (t.tip === 'harf') return t;
  if (t.tip === 'metal') return { kod: t.kod.toUpperCase(), bg: t.kod === 'Au' ? '#F6E7B8' : '#E6E8EC', fg: t.kod === 'Au' ? '#8A6512' : '#4B5563' };
  if (t.tip === 'bayrak') return { kod: t.kod.toUpperCase(), bg: '#EEF1F5', fg: colors.text.primary };
  return { kod: '', bg: t.bg, fg: t.fg };
}

function Metal({ kod, size }: { kod: 'Au' | 'Ag'; size: number }) {
  const altin = kod === 'Au';
  const id = `m${kod}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={altin ? '#FBE7A1' : '#F4F5F7'} />
          <Stop offset="0.55" stopColor={altin ? '#E2B23C' : '#B9BEC7'} />
          <Stop offset="1" stopColor={altin ? '#B9861C' : '#8C929C'} />
        </LinearGradient>
      </Defs>
      <Circle cx={20} cy={20} r={20} fill={`url(#${id})`} />
      <Circle cx={20} cy={20} r={15.5} fill="none" stroke={altin ? '#F8DE8A' : '#E9EBEE'} strokeOpacity={0.8} strokeWidth={1.2} />
      <SvgText x={20} y={24.5} fontSize={12.5} fontWeight="700" fill={altin ? '#6E4E0C' : '#3F4550'} textAnchor="middle">
        {kod}
      </SvgText>
    </Svg>
  );
}

export function AssetLogo({ name, size = 40 }: { name: string; size?: number }) {
  const t = turBul(name);
  const logolar = useLogolar();
  const [bozuk, setBozuk] = useState(false);
  const sembol = name.replace(/\.IS$/i, '').toLocaleUpperCase(YEREL);
  // Şirket logosu eklenmişse (config/logolar/THYAO.png) rozet yerine logo
  if (t.tip === 'harf' && !bozuk && logolar.has(sembol)) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
        <Image source={{ uri: logoAdresi(sembol) }} style={{ width: size, height: size }} resizeMode="contain" onError={() => setBozuk(true)} />
      </View>
    );
  }
  if (t.tip === 'bayrak') return <SvgXml xml={BAYRAK[t.kod]} width={size} height={size} />;
  if (t.tip === 'metal') return <Metal kod={t.kod} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      {t.tip === 'ikon' ? (
        <Ikon name={t.ikon} size={size * 0.5} color={t.fg} weight={t.ikon === 'logo-bitcoin' ? 'bold' : 'regular'} />
      ) : (
        <Text style={{ fontSize: size * (t.kod.length >= 5 ? 0.2 : t.kod.length === 4 ? 0.24 : 0.3), fontWeight: '700', color: t.fg, letterSpacing: -0.4 }}>{t.kod}</Text>
      )}
    </View>
  );
}
