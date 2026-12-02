/**
 * Master list of 48 single-use 3-character physical activation codes for products
 * (12 companies x 4 commercial products = 48 products).
 *
 * Rules:
 * - Strictly 3 characters combining uppercase letters (A-Z, excluding I/L/O)
 *   and digits (2-9, excluding 0/1) so printed physical cards are never misread.
 * - After answering a product's multiple-choice question correctly, the team
 *   enters any unused 3-character code from this list to activate the product (0 MC).
 * - Mirrors the printable facilitator document CODIGOS_PRODUCTOS_48.md 1-to-1.
 */
export const PRODUCT_ACTIVATION_CODES_48: readonly string[] = [
  '6VD', 'M76', 'FR2', '9VA', 'P5M', 'E73', 'Y6B', '26S',
  'Z79', 'SD6', 'Q9D', 'PQ7', 'P23', 'U25', '54M', 'VX7',
  '6Z8', '8C9', 'X4X', 'CA5', '8TP', '3WG', '49M', '5YP',
  'S77', 'C5V', 'C82', '8U5', '5KR', '94D', '3BC', '9ZA',
  'G3J', '58E', '4XC', 'AT4', 'B2U', 'WT5', 'A45', 'G3V',
  'VV2', 'P7F', 'US6', '69T', '3ZS', 'F44', 'B94', 'TG8',
] as const;

export const PRODUCT_ACTIVATION_CODE_SET: ReadonlySet<string> = new Set(
  PRODUCT_ACTIVATION_CODES_48
);

export function normalizeProductActivationCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
