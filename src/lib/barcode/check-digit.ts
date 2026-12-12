/**
 * The GS1 check digit of an EAN or UPC number given without it: from the rightmost digit leftwards
 * the digits are weighted 3, 1, 3, 1…, and the check digit brings their sum up to the next multiple
 * of ten (0 when it already is one). `digits` holds only the characters 0–9.
 */
export function checkDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const weight = i % 2 === 0 ? 3 : 1;
    sum += Number(digits[digits.length - 1 - i]) * weight;
  }
  return (10 - (sum % 10)) % 10;
}
