import { t as tx, YEREL } from '@/i18n';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import type { Mum, VarlikIslemi } from '@/api/varlik';
import { Ikon } from '@/components/ikon';
import { useKaydirmaKilidi } from '@/components/renkli-ekran';
import { useSwipeLock } from '@/hooks/use-swipe-lock';
import { colors } from '@/theme';

// Varlık sayfasının fiyat kutusu: büyük fiyat + değişim + çizgi / mum grafik.
// Hız için: grafik katmanı bir kez çizilir (memo); parmakla gezinince yalnız üstteki ince imleç katmanı ve fiyat yazısı değişir,
// o da yalnız gün değişince. Uzun dönemde mumlar birleştirilir (≤ 70), çizgi seyreltilir (≤ 160 nokta).
export const YESIL = '#22C55E';
export const KIRMIZI = '#F87171';

type Props = {
  seri: Mum[];
  tur: 'cizgi' | 'mum';
  renk: string;
  islemler?: VarlikIslemi[];
  donemAd: string;
  yukseklik?: number;
};

const para = (n: number) =>
  '₺' + n.toLocaleString(YEREL, { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: n >= 1000 ? 0 : 2 });
const yuzde = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}%${Math.abs(x * 100).toLocaleString(YEREL, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
const gunYaz = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(YEREL, { day: 'numeric', month: 'short', year: 'numeric' });

function birlestir(seri: Mum[], hedef: number): Mum[] {
  if (seri.length <= hedef) return seri;
  const adim = Math.ceil(seri.length / hedef);
  const out: Mum[] = [];
  for (let i = 0; i < seri.length; i += adim) {
    const p = seri.slice(i, i + adim);
    let y = -Infinity;
    let d = Infinity;
    for (const m of p) {
      y = Math.max(y, m.y ?? m.k);
      d = Math.min(d, m.d ?? m.k);
    }
    out.push({ g: p[p.length - 1].g, a: p[0].a ?? p[0].k, y, d, k: p[p.length - 1].k });
  }
  return out;
}

type Olcek = { x: (i: number) => number; y: (v: number) => number };

// Sabit katman: alan, çizgi / mumlar, işlem noktaları. Parmak hareketinde yeniden çizilmez.
const Katman = memo(function Katman({
  veri, tur, renk, w, H, olcek, noktalar,
}: { veri: Mum[]; tur: 'cizgi' | 'mum'; renk: string; w: number; H: number; olcek: Olcek; noktalar: { i: number; yon: 'al' | 'sat' }[] }) {
  const { x, y } = olcek;
  const n = veri.length;
  const cizgi = useMemo(() => veri.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(m.k).toFixed(1)}`).join(''), [veri, olcek]);
  const govde = Math.max(2, Math.min(8, (w / n) * 0.6));
  return (
    <Svg width={w} height={H}>
      <Defs>
        <LinearGradient id="vgDolgu" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={renk} stopOpacity={0.3} />
          <Stop offset="1" stopColor={renk} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Line x1={0} x2={w} y1={y(veri[0].k)} y2={y(veri[0].k)} stroke="rgba(255,255,255,0.18)" strokeDasharray="2 5" />
      {tur === 'cizgi' ? (
        <>
          <Path d={`${cizgi}L${x(n - 1).toFixed(1)},${H}L0,${H}Z`} fill="url(#vgDolgu)" />
          <Path d={cizgi} stroke={renk} strokeWidth={2} fill="none" strokeLinejoin="round" />
          <Circle cx={x(n - 1)} cy={y(veri[n - 1].k)} r={4} fill={renk} />
        </>
      ) : (
        veri.map((m, i) => {
          const a = m.a ?? m.k;
          const c = m.k >= a ? YESIL : KIRMIZI;
          return (
            <G key={m.g}>
              <Line x1={x(i)} x2={x(i)} y1={y(m.y ?? m.k)} y2={y(m.d ?? m.k)} stroke={c} strokeWidth={1} />
              <Rect x={x(i) - govde / 2} y={y(Math.max(a, m.k))} width={govde} height={Math.max(1, Math.abs(y(a) - y(m.k)))} fill={c} />
            </G>
          );
        })
      )}
      {noktalar.map((p, j) => (
        <Circle key={j} cx={x(p.i)} cy={y(veri[p.i].k)} r={4.5} fill={p.yon === 'al' ? YESIL : KIRMIZI} stroke="#000" strokeWidth={2} />
      ))}
    </Svg>
  );
});

export function VarlikGrafik({ seri, tur, renk, islemler = [], donemAd, yukseklik = 200 }: Props) {
  const [w, setW] = useState(0);
  const [sec, setSec] = useState<number | null>(null);
  const son = useRef<number | null>(null);
  const sekmeKilit = useSwipeLock();
  const sayfaKilit = useKaydirmaKilidi();
  const kilit = (k: boolean) => {
    sekmeKilit(k);
    sayfaKilit(k);
  };
  const solX = useRef(0); // grafiğin ekrandaki sol kenarı (pageX'ten yerel x'e çevirmek için)
  // Yakınlaştırma: görünen pencere, ham serinin [a, b] aralığı. İki parmak sıkıştır/aç ve kaydır, ya da + / − düğmeleri.
  const N = seri.length;
  const [zHam, setZ] = useState<[number, number]>([0, Math.max(0, N - 1)]);
  useEffect(() => setZ([0, Math.max(0, N - 1)]), [seri]);
  // dönem değişince eski pencere yeni seriye taşmasın
  const z: [number, number] = zHam[1] <= N - 1 && zHam[0] <= zHam[1] ? zHam : [0, Math.max(0, N - 1)];
  const tutam = useRef<{ uzak: number; orta: number; a: number; b: number } | null>(null);
  const EN_AZ = Math.min(10, N); // en çok bu kadar güne kadar yakınlaş
  const pencereAyarla = (a: number, uz: number) => {
    const L = Math.max(EN_AZ - 1, Math.min(N - 1, uz));
    const bas = Math.max(0, Math.min(N - 1 - L, a));
    setZ([Math.round(bas), Math.round(bas + L)]);
  };
  const yakin = z[1] - z[0] < N - 1;
  const H = yukseklik;

  const veri = useMemo(() => birlestir(seri.slice(z[0], z[1] + 1), tur === 'mum' ? 70 : 160), [seri, tur, z[0], z[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = veri.length;
  const olcek = useMemo<Olcek>(() => {
    let mn = Infinity;
    let mx = -Infinity;
    for (const m of veri) {
      mn = Math.min(mn, tur === 'mum' ? (m.d ?? m.k) : m.k);
      mx = Math.max(mx, tur === 'mum' ? (m.y ?? m.k) : m.k);
    }
    const pad = (mx - mn) * 0.08 || mx * 0.01 || 1;
    const lo = mn - pad;
    const hi = mx + pad;
    return {
      x: (i: number) => (n <= 1 ? w / 2 : (i / (n - 1)) * w),
      y: (v: number) => (1 - (v - lo) / (hi - lo)) * H,
    };
  }, [veri, tur, w, H, n]);
  const noktalar = useMemo(
    () =>
      n === 0
        ? []
        : islemler
            .filter((t) => t.gun >= veri[0].g)
            .map((t) => ({ i: veri.findIndex((m) => m.g >= t.gun), yon: t.yon }))
            .filter((p) => p.i >= 0),
    [islemler, veri, n],
  );

  if (n < 2) {
    return (
      <View style={{ height: H + 70, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={st.alt}>{tx('Bu dönem için yeterli fiyat yok.')}</Text>
      </View>
    );
  }

  const dokun = (e: GestureResponderEvent) => {
    if (!w) return;
    const ts = e.nativeEvent.touches;
    if (ts && ts.length >= 2) {
      // iki parmak: sıkıştır / aç (yakınlaştır) ve birlikte kaydır
      const x1 = ts[0].pageX - solX.current;
      const x2 = ts[1].pageX - solX.current;
      const uzak = Math.max(20, Math.abs(x2 - x1));
      const orta = (x1 + x2) / 2;
      if (!tutam.current) {
        tutam.current = { uzak, orta, a: z[0], b: z[1] };
        if (son.current !== null) {
          son.current = null;
          setSec(null);
        }
        return;
      }
      const t0 = tutam.current;
      const L0 = t0.b - t0.a;
      const L = L0 * (t0.uzak / uzak);
      const capa = t0.a + (t0.orta / w) * L0; // parmakların altındaki gün yerinde kalsın
      pencereAyarla(capa - (orta / w) * L, L);
      return;
    }
    if (tutam.current) return; // ikinci parmak kalktı: imleç yeniden ilk dokunuşta başlasın
    const lx = e.nativeEvent.pageX - solX.current;
    const i = Math.max(0, Math.min(n - 1, Math.round((lx / w) * (n - 1))));
    if (i !== son.current) {
      son.current = i;
      setSec(i);
    }
  };
  const birak = () => {
    tutam.current = null;
    kilit(false);
    son.current = null;
    setSec(null);
  };

  const m = veri[sec ?? n - 1];
  const deg = m.k / veri[0].k - 1;
  const dc = deg >= 0 ? YESIL : KIRMIZI;

  return (
    <View style={{ gap: 10 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={st.fiyat}>{para(m.k)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={[st.hap, { backgroundColor: dc + '22' }]}>
            <Text style={[st.hapYazi, { color: dc }]}>{yuzde(deg)}</Text>
          </View>
          <Text style={st.alt}>{sec === null ? donemAd : gunYaz(m.g)}</Text>
        </View>
        <Text style={[st.alt, { opacity: sec !== null && tur === 'mum' ? 1 : 0 }]}>
          A {para(m.a ?? m.k)} · Y {para(m.y ?? m.k)} · D {para(m.d ?? m.k)}
        </Text>
      </View>
      <View
        style={{ height: H }}
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          kilit(true);
          // ilk dokunuşta hedef kapsayıcının kendisi (SVG'ler dokunma almıyor): sol kenar = pageX - locationX
          solX.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
          dokun(e);
        }}
        onResponderMove={dokun}
        onResponderTerminationRequest={() => false}
        onResponderRelease={birak}
        onResponderTerminate={birak}
      >
        {w > 0 && (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Katman veri={veri} tur={tur} renk={renk} w={w} H={H} olcek={olcek} noktalar={noktalar} />
            {sec !== null && (
              <Svg width={w} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
                <Line x1={olcek.x(sec)} x2={olcek.x(sec)} y1={0} y2={H} stroke="rgba(255,255,255,0.4)" strokeWidth={1} />
                <Circle cx={olcek.x(sec)} cy={olcek.y(m.k)} r={5} fill={renk} stroke="#fff" strokeWidth={2} />
              </Svg>
            )}
          </View>
        )}
        <View style={st.yakinlik}>
          {yakin && (
            <Pressable style={st.yBtn} onPress={() => setZ([0, N - 1])} accessibilityLabel={tx('Tümünü göster')} hitSlop={4}>
              <Ikon name="refresh" size={14} color={colors.text.primary} />
            </Pressable>
          )}
          <Pressable
            style={[st.yBtn, z[1] - z[0] <= EN_AZ - 1 && { opacity: 0.35 }]}
            onPress={() => {
              const L = z[1] - z[0];
              pencereAyarla(z[0] + L * 0.25, L * 0.5);
            }}
            accessibilityLabel={tx('Yakınlaştır')}
            hitSlop={4}
          >
            <Ikon name="add" size={15} color={colors.text.primary} />
          </Pressable>
          <Pressable
            style={[st.yBtn, !yakin && { opacity: 0.35 }]}
            onPress={() => {
              const L = z[1] - z[0];
              pencereAyarla(z[0] - L * 0.5, L * 2);
            }}
            accessibilityLabel={tx('Uzaklaştır')}
            hitSlop={4}
          >
            <Ikon name="remove" size={15} color={colors.text.primary} />
          </Pressable>
        </View>
      </View>
      <Text style={[st.alt, { textAlign: 'center' }]}>
        {yakin ? `${gunYaz(seri[z[0]].g)} – ${gunYaz(seri[z[1]].g)}` : tx('Dokun ve kaydır · iki parmakla yakınlaştır')}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  fiyat: { fontSize: 34, fontWeight: '800', color: colors.text.primary, letterSpacing: -0.5 },
  hap: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  hapYazi: { fontSize: 12, fontWeight: '800' },
  alt: { fontSize: 12, color: colors.text.secondary },
  yakinlik: { position: 'absolute', top: 0, right: 10, flexDirection: 'row', gap: 6 },
  yBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(20,20,24,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
