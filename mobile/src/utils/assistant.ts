import { t, YEREL } from '@/i18n';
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

const SRC = t('Bugünün önerisi ({a}) · model {b}', { a: mockRecommendation.date, b: mockRecommendation.modelVersion });

// Türkçe büyük/küçük harf ve şapkalardan bağımsız eşleştirme
const norm = (s: string) =>
  s
    .toLocaleLowerCase(YEREL)
    .replace(/[âà]/g, 'a')
    .replace(/[^a-zçğıöşü0-9 ]/g, ' ');

type Rule = { keys: string[]; reply: () => Reply };

const RULES: Rule[] = [
  // ── Güvenlik kuralları önce: kişisel al-sat tavsiyesi ve garanti yok ──
  {
    keys: [t('hangi hisse'), t('ne alayım'), t('ne almalı'), 'zengin', 'garanti', t('kesin kazan'), t('kaldıraç')],
    reply: () => ({
      refused: true,
      text:
        t('Bu soruya "şunu al" diye cevap veremem. PortföyAI bir simülatör; kimseye kişisel yatırım tavsiyesi vermez ve kazanç garantisi yoktur.\n\nAma modelin bugün ne düşündüğünü ve nedenini anlatabilirim.'),
      followUps: [t('Bugün ne öneriyorsun?'), t('Bu öneri riskli mi?')],
    }),
  },
  {
    keys: [t('neden altın'), t('altın')],
    reply: () => ({
      text:
        t('Model bugün gram altını %15 ile %20 arasında artırmayı öneriyor. Dört uzmanın üçü aynı yöne bakıyor:\n\n• Altın 3 aydır yükselişte.\n• Enflasyon beklentisi arttı; böyle dönemlerde altın değerini korur.\n• Son haberler altın lehine.\n\nRisk uzmanı ise hisseleri biraz azaltmayı istedi; THYAO ve USD payı bu yüzden düştü.'),
      blocks: [{ kind: 'agents' }],
      source: SRC,
      action: { label: t('Önerinin tamamı'), href: 'oneri' },
      followUps: [t('Bu öneri riskli mi?'), 'Enflasyon nedir?', t('Masrafı ne kadar?')],
    }),
  },
  {
    keys: [t('bugün'), t('öneri ne'), t('ne öneriyorsun'), t('değişiyor')],
    reply: () => ({
      text: t('Bugün üç yatırımın payı değişiyor, diğerleri aynı kalıyor:'),
      blocks: [{ kind: 'changes' }],
      source: SRC,
      action: { label: t('Önerinin tamamı'), href: 'oneri' },
      followUps: [t('Neden altın?'), 'Uygulamazsam ne olur?'],
    }),
  },
  {
    keys: ['risk', 'tehlike', 'kaybeder'],
    reply: () => ({
      text:
        t('Bu öneri portföyünün riskini biraz düşürüyor. Altın genelde hisselerle aynı anda düşmediği için dengeyi artırır.\n\nYine de geçmişte kötü aylarda bu tür bir portföy bir ayda %6 civarında değer kaybetti. Bu tekrar olabilir.'),
      blocks: [{ kind: 'risk', level: 2, label: t('Orta'), note: t('Senin risk profiline uygun') }],
      source: SRC,
      followUps: ['Uygulamazsam ne olur?', 'Kriz olursa ne olur?'],
    }),
  },
  {
    keys: ['uygulamaz', 'yapmazsam', 'reddet'],
    reply: () => ({
      text:
        t('Hiçbir şey zorunlu değil, portföyün olduğu gibi kalır. Modelin tahminine göre 1 ay sonra fark küçük olur:'),
      blocks: [
        {
          kind: 'compare',
          unit: t('% (tahmini aylık getiri)'),
          rows: [
            { label: t('Öneriyi uygularsan'), value: 1.6, color: '#4F46E5' },
            { label: t('Olduğu gibi bırakırsan'), value: 1.2, color: '#94A3B8' },
          ],
        },
      ],
      source: SRC + ' · tahmindir, garanti değildir',
      followUps: [t('Masrafı ne kadar?'), t('AI ne kadar başarılı?')],
    }),
  },
  {
    keys: ['masraf', 'komisyon', t('ücret'), 'vergi'],
    reply: () => {
      const rows = [
        { label: t('Alış-satış farkı'), value: 31 },
        { label: t('Aracı kurum komisyonu'), value: 19 },
        { label: 'BSMV (vergi)', value: 1 },
      ];
      return {
        text: t('Öneriyi uygulamak için yaklaşık {a} TL alım-satım yapılır. Tahmini masraf:', { a: Math.round(mockPortfolio.totalValue * 0.1).toLocaleString(YEREL) }),
        blocks: [{ kind: 'fees', rows, total: rows.reduce((a, r) => a + r.value, 0) }],
        source: 'Masraf tablosu · 01.11.2026 tarihli oranlar (tahmini)',
        action: { label: t('Masraf hesapla'), href: '/arac/masraf' },
        followUps: ['Uygulamazsam ne olur?'],
      };
    },
  },
  {
    keys: [t('başarı'), t('doğru'), t('güven'), 'emin'],
    reply: () => ({
      text: t('Son {a} önerinin %{b} kadarı 1 ay sonra doğru çıktı. Ortalama aylık getiri %{c}; bu, parayı eşit dağıtmaktan %{d} daha iyi.\n\nYani her zaman haklı değil. Bu yüzden her önerinin nedenini gösteriyoruz.', { a: mockModelStats.recs, b: mockModelStats.hitRate, c: String(mockModelStats.avgMonthly).replace('.', ','), d: String(mockModelStats.vsEqualWeight).replace('.', ',') }),
      source: t('Son {a} öneri · model {b} tarihinde eğitildi', { a: mockModelStats.recs, b: mockModelInfo.trainedAt }),
      action: { label: t('Veri ve model'), href: '/veri' },
      followUps: [t('Neden altın?'), t('Bu öneri riskli mi?')],
    }),
  },
  {
    keys: ['enflasyon'],
    reply: () => ({
      text:
        t('Enflasyon, fiyatların genel olarak artmasıdır. Enflasyon %30 ise bugün 100 TL olan alışveriş bir yıl sonra yaklaşık 130 TL olur.\n\nParan %30 kazanmıyorsa aslında alım gücün azalıyor. Bu yüzden uygulamada "reel getiri" (enflasyondan arındırılmış kazanç) da gösteriyoruz.'),
      followUps: [t('Neden altın?'), 'Reel getiri nedir?'],
    }),
  },
  {
    keys: ['reel'],
    reply: () => ({
      text: t('Reel getiri, enflasyonu çıkardıktan sonra kalan gerçek kazançtır. Senin portföyün bu yıl reel olarak %{a} kazandırdı; yani enflasyonun biraz üstündesin.', { a: String(mockPortfolio.realReturnPct).replace('.', ',') }),
      action: { label: t('Portföyüme git'), href: '/portfoy' },
      followUps: ['Enflasyon nedir?'],
    }),
  },
  {
    keys: ['kriz', t('çöküş'), t('düşerse')],
    reply: () => ({
      text:
        t('Bunu Simülatör sekmesindeki "Stres testi" ile kendin deneyebilirsin: borsa %20 düşerse, dolar %15 artarsa gibi değerleri sen girersin, portföyünün ne olacağını görürsün.'),
      followUps: [t('Bu öneri riskli mi?')],
    }),
  },
  {
    keys: [t('portföy'), t('nasıl gidiyor'), 'durum'],
    reply: () => ({
      text: t('Ana portföyün şu an {a} TL. Bugün %{b} arttı. En büyük payın mevduatta, ardından gram altın geliyor.', { a: mockPortfolio.totalValue.toLocaleString(YEREL, { maximumFractionDigits: 0 }), b: String(mockPortfolio.dailyChangePct).replace('.', ',') }),
      action: { label: t('Portföyüme git'), href: '/portfoy' },
      followUps: [t('Bugün ne öneriyorsun?'), t('Bu öneri riskli mi?')],
    }),
  },
];

const FALLBACK: Reply = {
  text:
    t('Bunu tam anlayamadım. Ben portföyün, bugünün önerisi ve temel finans kavramları hakkında yardımcı olabilirim. Şunlardan birini dene:'),
  followUps: [t('Bugün ne öneriyorsun?'), t('Neden altın?'), 'Enflasyon nedir?'],
};

export function answer(question: string): Reply {
  const q = norm(question);
  const rule = RULES.find((r) => r.keys.some((k) => q.includes(norm(k).trim())));
  return rule ? rule.reply() : FALLBACK;
}

// Boş sohbette gösterilen başlangıç kartları
export const STARTERS = [
  { icon: 'sparkles', title: t('Bugünün önerisi'), q: t('Bugün ne öneriyorsun?') },
  { icon: 'help-buoy-outline', title: 'Neden bu karar?', q: t('Neden altın?') },
  { icon: 'shield-checkmark-outline', title: t('Risk'), q: t('Bu öneri riskli mi?') },
  { icon: 'receipt-outline', title: t('Masraflar'), q: t('Masrafı ne kadar?') },
] as const;

export const AGENT_SHARE = mockAgents;
export const MAX_QUESTION = 300; // FR-064: soru uzunluğu sınırı
