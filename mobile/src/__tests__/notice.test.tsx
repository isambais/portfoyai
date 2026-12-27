// Bileşen testi: uyarı şeridi mesajı gösterir, eylem butonu varsa çalışır (NFR-041)
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Notice } from '@/components/notice';

describe('Notice', () => {
  it('mesajı gösterir; eylem yoksa buton yok', async () => {
    await render(<Notice variant="warning" message="Veriler güncel değil." />);
    expect(screen.getByText('Veriler güncel değil.')).toBeTruthy();
    expect(screen.queryByText(/→/)).toBeNull();
  });

  it('eylem butonuna basınca geri çağrı çalışır', async () => {
    const tik = jest.fn();
    await render(<Notice variant="danger" message="Sunucuya ulaşılamadı" actionLabel="Tekrar dene" onAction={tik} />);
    await fireEvent.press(screen.getByText('Tekrar dene →'));
    expect(tik).toHaveBeenCalledTimes(1);
  });
});
