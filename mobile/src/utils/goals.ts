// FR-020 / FR-021: hedef hesapları
import { t } from '@/i18n';
import { EXPECTED_INFLATION, type Goal, TODAY_YM, type YM } from '@/data/mock';

export const monthsBetween = (a: YM, b: YM) => (b.y - a.y) * 12 + (b.m - a.m);
const MONTHS = [t('Oca'), t('Şub'), t('Mar'), t('Nis'), t('May'), t('Haz'), t('Tem'), t('Ağu'), t('Eyl'), t('Eki'), t('Kas'), t('Ara')];
export const ymText = (d: YM) => `${MONTHS[d.m - 1]} ${d.y}`;

/**
 * left        = kalan ay
 * progress    = birikim ÷ hedef                       (bugünkü parayla)
 * expected    = geçen süre ÷ toplam süre              (bu zamana kadar "olması gereken" ilerleme)
 * onTrack     = progress ≥ expected                   (FR-021: yolunda / geride)
 * monthly     = (hedef − birikim) ÷ kalan ay          (bugünkü parayla, her yıl enflasyon kadar artırılarak)
 * futureCost  = hedef × (1 + enflasyon)^(kalan ay/12) (FR-020: hedefin o tarihteki fiyatı)
 */
export function goalStats(g: Goal) {
  const left = Math.max(0, monthsBetween(TODAY_YM, g.due));
  const total = Math.max(1, monthsBetween(g.created, g.due));
  const progress = Math.min(1, g.saved / g.target);
  const expected = Math.min(1, Math.max(0, (total - left) / total));
  const monthly = left > 0 ? Math.max(0, g.target - g.saved) / left : 0;
  const futureCost = g.target * Math.pow(1 + EXPECTED_INFLATION, left / 12);
  return { left, progress, expected, onTrack: progress >= expected - 0.005, monthly, futureCost, done: g.saved >= g.target };
}
