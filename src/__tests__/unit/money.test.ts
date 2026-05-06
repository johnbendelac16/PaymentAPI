import { toMinorUnits, fromMinorUnits } from '../../utils/money';

describe('toMinorUnits', () => {
  it('converts "80.00" to 8000', () => expect(toMinorUnits('80.00')).toBe(8000));
  it('converts "0.50" to 50', () => expect(toMinorUnits('0.50')).toBe(50));
  it('converts "100" (no decimal) to 10000', () => expect(toMinorUnits('100')).toBe(10000));
  it('converts "0.01" to 1', () => expect(toMinorUnits('0.01')).toBe(1));
  it('truncates beyond 2 decimal places', () => expect(toMinorUnits('1.999')).toBe(199));
});

describe('fromMinorUnits', () => {
  it('formats 8000 as "80.00"', () => expect(fromMinorUnits(8000)).toBe('80.00'));
  it('formats 50 as "0.50"', () => expect(fromMinorUnits(50)).toBe('0.50'));
  it('formats 10000 as "100.00"', () => expect(fromMinorUnits(10000)).toBe('100.00'));
  it('formats 0 as "0.00"', () => expect(fromMinorUnits(0)).toBe('0.00'));
  it('formats 1 as "0.01"', () => expect(fromMinorUnits(1)).toBe('0.01'));
});

describe('roundtrip', () => {
  it('toMinorUnits(fromMinorUnits(x)) === x', () => {
    expect(toMinorUnits(fromMinorUnits(8050))).toBe(8050);
  });
});
