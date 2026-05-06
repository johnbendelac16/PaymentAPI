// Parse decimal string to minor units — avoids floating point
export function toMinorUnits(amount: string): number {
  const [intPart, decPart = ''] = amount.split('.');
  const paddedDec = decPart.padEnd(2, '0').slice(0, 2);
  return parseInt(intPart, 10) * 100 + parseInt(paddedDec, 10);
}

// Format minor units to decimal string
export function fromMinorUnits(minor: number): string {
  const int = Math.floor(minor / 100);
  const dec = (minor % 100).toString().padStart(2, '0');
  return `${int}.${dec}`;
}
