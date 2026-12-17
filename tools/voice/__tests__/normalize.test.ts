import { describe, expect, it } from '@jest/globals';
import { normalizeVi, numberToWordsVi } from '../normalize';

describe('Northern number reading', () => {
  it.each([
    [0, 'không'],
    [1, 'một'],
    [4, 'bốn'],
    [5, 'năm'],
    [10, 'mười'],
    [11, 'mười một'],
    [14, 'mười bốn'],
    [15, 'mười lăm'],
    [20, 'hai mươi'],
    [21, 'hai mươi mốt'],
    [24, 'hai mươi tư'],
    [25, 'hai mươi lăm'],
    [100, 'một trăm'],
    [101, 'một trăm linh một'],
    [104, 'một trăm linh bốn'],
    [105, 'một trăm linh năm'],
    [110, 'một trăm mười'],
    [115, 'một trăm mười lăm'],
    [121, 'một trăm hai mươi mốt'],
    [999, 'chín trăm chín mươi chín'],
  ])('%i → %s', (n, words) => {
    expect(numberToWordsVi(n)).toBe(words);
  });

  it('reads a long number digit by digit', () => {
    expect(numberToWordsVi(2025)).toBe('hai không hai năm');
  });

  it('refuses what is not a count', () => {
    expect(() => numberToWordsVi(-1)).toThrow();
    expect(() => numberToWordsVi(1.5)).toThrow();
  });
});

describe('normalizeVi', () => {
  it('leaves plain words alone', () => {
    expect(normalizeVi('Bắt đầu!')).toBe('Bắt đầu!');
  });

  it('reads decimals with "phẩy" and units as words', () => {
    expect(normalizeVi('lên 0,7 giây · đầu hiệp 0,5 giây')).toBe(
      'lên không phẩy bảy giây, đầu hiệp không phẩy năm giây'
    );
    expect(normalizeVi('cách khoảng 2,5 m')).toBe(
      'cách khoảng hai phẩy năm mét'
    );
    expect(normalizeVi('12 s')).toBe('mười hai giây');
    expect(normalizeVi('Độ sâu 80%')).toBe('Độ sâu tám mươi phần trăm');
  });

  it('reads angles and bounds', () => {
    expect(normalizeVi('đo được 22° · nên ≤ 15°')).toBe(
      'đo được hai mươi hai độ, nên không quá mười lăm độ'
    );
    expect(normalizeVi('≥ 90°')).toBe('ít nhất chín mươi độ');
  });

  it('does not take a word starting with m or s for a unit', () => {
    expect(normalizeVi('2 mét')).toBe('hai mét');
    expect(normalizeVi('3 sáu')).toBe('ba sáu');
  });
});
