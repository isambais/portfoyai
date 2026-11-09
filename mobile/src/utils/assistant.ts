import { mockAgents, mockModelInfo, mockModelStats, mockPortfolio, mockRecommendation } from '@/data/mock';

// UC-26 / FR-064–067: AI asistanın SAHTE cevap motoru.
// Gerçekte burada dil modeli + o günün öneri verisi olacak. Şimdilik anahtar kelimeye göre
// hazır cevap seçiyoruz; ekranın tasarımı gerçek motor gelince değişmeyecek.

// Cevabın içine gömülen küçük görseller (metin yerine resimle anlatmak için)
export type Block =
  | { kind: 'agents' } //                     kararı kim ne kadar etkiledi
  | { kind: 'changes' } //                    bugün ne değişiyor
  | { kind: 'risk'; level: 1 | 2 | 3; label: string; note: string }
  | { kind: 'compare'; rows: { label: string; value: number; color: string }[]; unit: string }
  | { kind: 'fees'; rows: { label: string; value: number }[]; total: number };

export type Reply = {
  text: string;
  blocks?: Block[];
  source?: string; //          cevap neye dayanıyor (FR-066: kaynak göster)
  action?: { label: string; href: 'oneri' | '/arac/masraf' | '/veri' | '/portfoy' };
  followUps?: string[];
  refused?: boolean; //        yatırım tavsiyesi / konu dışı → nazikçe reddedildi (FR-067)
};

const SRC = `Bugünün önerisi (${mockRecommendation.date}) · model ${mockRecommendation.modelVersion}`;

// Türkçe büyük/küçük harf ve şapkalardan bağımsız eşleştirme
const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[âà]/g, 'a')
    .replace(/[^a-zçğıöşü0-9 ]/g, ' ');

type Rule = { keys: string[]; reply: () => Reply };

const RULES: Rule[] = [
  // ── Güvenlik kuralları önce: kişisel al-sat tavsiyesi ve garanti yok ──
  {
    keys: ['hangi hisse', 'ne alayım', 'ne almalı', 'zengin', 'garanti', 'kesin kazan', 'kaldıraç'],
    reply: () => ({
      refused: true,
      text:
        'Bu soruya "şunu al" diye cevap veremem. PortföyAI bir simülatör; kimseye kişisel yatırım tavsiyesi vermez ve kazanç garantisi yoktur.\n\nAma modelin bugün ne düşündüğünü ve nedenini anlatabilirim.',
      followUps: ['Bugün ne öneriyorsun?', 'Bu öneri riskli mi?'],
    }),
  },
  {
    keys: ['neden altın', 'altın'],
    reply: () => ({
      text:
        'Model bugün gram altını %15 ile %20 arasında artırmayı öneriyor. Dört uzmanın üçü aynı yöne bakıyor:\n\n• Altın 3 aydır yükselişte.\n• Enflasyon beklentisi arttı; böyle dönemlerde altın değerini korur.\n• Son haberler altın lehine.\n\nRisk uzmanı ise hisseleri biraz azaltmayı istedi; THYAO ve USD payı bu yüzden düştü.',
      blocks: [{ kind: 'agents' }],
      source: SRC,
      action: { label: 'Önerinin tamamı', href: 'oneri' },
      followUps: ['Bu öneri riskli mi?', 'Enflasyon nedir?', 'Masrafı ne kadar?'],
    }),
  },
  {
    keys: ['bugün', 'öneri ne', 'ne öneriyorsun', 'değişiyor'],
    reply: () => ({
      text: 'Bugün üç yatırımın payı değişiyor, diğerleri aynı kalıyor:',
      blocks: [{ kind: 'changes' }],
      source: SRC,
      action: { label: 'Önerinin tamamı', href: 'oneri' },
      followUps: ['Neden altın?', 'Uygulamazsam ne olur?'],
    }),
  },
  {
    keys: ['risk', 'tehlike', 'kaybeder'],
    reply: () => ({
      text:
        'Bu öneri portföyünün riskini biraz düşürüyor. Altın genelde hisselerle aynı anda düşmediği için dengeyi artırır.\n\nYine de geçmişte kötü aylarda bu tür bir portföy bir ayda %6 civarında değer kaybetti. Bu tekrar olabilir.',
      blocks: [{ kind: 'risk', level: 2, label: 'Orta', note: 'Senin risk profiline uygun' }],
      source: SRC,
      followUps: ['Uygulamazsam ne olur?', 'Kriz olursa ne olur?'],
    }),
  },
  {
    keys: ['uygulamaz', 'yapmazsam', 'reddet'],
    reply: () => ({
      text:
        'Hiçbir şey zorunlu değil, portföyün olduğu gibi kalır. Modelin tahminine göre 1 ay sonra fark küçük olur:',
      blocks: [
        {
          kind: 'compare',
          unit: '% (tahmini aylık getiri)',
          rows: [
            { label: 'Öneriyi uygularsan', value: 1.6, color: '#4F46E5' },
            { label: 'Olduğu gibi bırakırsan', value: 1.2, color: '#94A3B8' },
          ],
        },
      ],
      source: SRC + ' · tahmindir, garanti değildir',
      followUps: ['Masrafı ne kadar?', 'AI ne kadar başarılı?'],
    }),
  },
  {
    keys: ['masraf', 'komisyon', 'ücret', 'vergi'],
    reply: () => {
      const rows = [
        { label: 'Alış-satış farkı', value: 31 },
        { label: 'Aracı kurum komisyonu', value: 19 },
        { label: 'BSMV (vergi)', value: 1 },
      ];
      return {
        text: `Öneriyi uygulamak için yaklaşık ${Math.round(mockPortfolio.totalValue * 0.1).toLocaleString('tr-TR')} TL alım-satım yapılır. Tahmini masraf:`,
        blocks: [{ kind: 'fees', rows, total: rows.reduce((a, r) => a + r.value, 0) }],
        source: 'Masraf tablosu · 01.11.2026 tarihli oranlar (tahmini)',
        action: { label: 'Masraf hesapla', href: '/arac/masraf' },
        followUps: ['Uygulamazsam ne olur?'],
      };
    },
  },
  {
    keys: ['başarı', 'doğru', 'güven', 'emin'],
    reply: () => ({
      text: `Son ${mockModelStats.recs} önerinin %${mockModelStats.hitRate} kadarı 1 ay sonra doğru çıktı. Ortalama aylık getiri %${String(mockModelStats.avgMonthly).replace('.', ',')}; bu, parayı eşit dağıtmaktan %${String(mockModelStats.vsEqualWeight).replace('.', ',')} daha iyi.\n\nYani her zaman haklı değil. Bu yüzden her önerinin nedenini gösteriyoruz.`,
      source: `Son ${mockModelStats.recs} öneri · model ${mockModelInfo.trainedAt} tarihinde eğitildi`,
      action: { label: 'Veri ve model', href: '/veri' },
      followUps: ['Neden altın?', 'Bu öneri riskli mi?'],
    }),
  },
  {
    keys: ['enflasyon'],
    reply: () => ({
      text:
        'Enflasyon, fiyatların genel olarak artmasıdır. Enflasyon %30 ise bugün 100 TL olan alışveriş bir yıl sonra yaklaşık 130 TL olur.\n\nParan %30 kazanmıyorsa aslında alım gücün azalıyor. Bu yüzden uygulamada "reel getiri" (enflasyondan arındırılmış kazanç) da gösteriyoruz.',
      followUps: ['Neden altın?', 'Reel getiri nedir?'],
    }),
  },
  {
    keys: ['reel'],
    reply: () => ({
      text: `Reel getiri, enflasyonu çıkardıktan sonra kalan gerçek kazançtır. Senin portföyün bu yıl reel olarak %${String(mockPortfolio.realReturnPct).replace('.', ',')} kazandırdı; yani enflasyonun biraz üstündesin.`,
      action: { label: 'Portföyüme git', href: '/portfoy' },
      followUps: ['Enflasyon nedir?'],
    }),
  },
  {
    keys: ['kriz', 'çöküş', 'düşerse'],
    reply: () => ({
      text:
        'Bunu Simülatör sekmesindeki "Stres testi" ile kendin deneyebilirsin: borsa %20 düşerse, dolar %15 artarsa gibi değerleri sen girersin, portföyünün ne olacağını görürsün.',
      followUps: ['Bu öneri riskli mi?'],
    }),
  },
  {
    keys: ['portföy', 'nasıl gidiyor', 'durum'],
    reply: () => ({
      text: `Ana portföyün şu an ${mockPortfolio.totalValue.toLocaleString('tr-TR', { maximumFractionDigits: 0 })} TL. Bugün %${String(mockPortfolio.dailyChangePct).replace('.', ',')} arttı. En büyük payın mevduatta, ardından gram altın geliyor.`,
      action: { label: 'Portföyüme git', href: '/portfoy' },
      followUps: ['Bugün ne öneriyorsun?', 'Bu öneri riskli mi?'],
    }),
  },
];

const FALLBACK: Reply = {
  text:
    'Bunu tam anlayamadım. Ben portföyün, bugünün önerisi ve temel finans kavramları hakkında yardımcı olabilirim. Şunlardan birini dene:',
  followUps: ['Bugün ne öneriyorsun?', 'Neden altın?', 'Enflasyon nedir?'],
};

export function answer(question: string): Reply {
  const q = norm(question);
  const rule = RULES.find((r) => r.keys.some((k) => q.includes(norm(k).trim())));
  return rule ? rule.reply() : FALLBACK;
}

// Boş sohbette gösterilen başlangıç kartları
export const STARTERS = [
  { icon: 'sparkles', title: 'Bugünün önerisi', q: 'Bugün ne öneriyorsun?' },
  { icon: 'help-buoy-outline', title: 'Neden bu karar?', q: 'Neden altın?' },
  { icon: 'shield-checkmark-outline', title: 'Risk', q: 'Bu öneri riskli mi?' },
  { icon: 'receipt-outline', title: 'Masraflar', q: 'Masrafı ne kadar?' },
] as const;

export const AGENT_SHARE = mockAgents;
export const MAX_QUESTION = 300; // FR-064: soru uzunluğu sınırı
