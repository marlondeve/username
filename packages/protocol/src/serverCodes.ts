/**
 * Master list of 192 single-use physical voucher codes for server purchases
 * (48 commercial products x up to 4 servers per product = 192 codes).
 *
 * Rules:
 * - Strictly 4 characters combining uppercase letters (A-Z, excluding I/L/O)
 *   and digits (2-9, excluding 0/1) so printed physical cards are never misread.
 * - Any unused code from this list can be redeemed once for any active own product
 *   upon paying the server cost (100 MC).
 * - Mirrors the printable facilitator document CODIGOS_SERVIDORES_192.md 1-to-1.
 */
export const SERVER_ACCESS_CODES_192: readonly string[] = [
  '5RG6', 'Z3H2', 'RT4T', 'K3YU', '7QGP', 'CNC8', '7XDG', '9JDE',
  'SP43', 'B3BH', 'WW5S', 'Z3UH', '2MWA', 'VN82', 'DH3W', '5VPS',
  '64FM', 'C5QR', '2MXM', 'SM9B', '9PXT', 'Z9GK', 'XEZ6', '3XSH',
  'QP2D', '6F5V', '4JVR', '6Y2D', '3TGM', '2QUT', 'FYB6', '9QEK',
  'J7E8', '94SM', '4TXC', 'ZN84', 'HW9W', 'T2FP', 'DAE3', 'UU45',
  '8SB3', 'Z5DD', 'D4TY', '3GXB', 'S7NU', 'W8HW', 'C9NE', 'KZP8',
  'AXF2', '59XN', 'JDR7', 'CQT6', 'XNV4', 'G6V3', 'R7R5', 'U39M',
  'E2TP', 'BV52', 'MME9', '9GM3', 'KC7E', 'VA7J', 'JM4X', '73AK',
  '5RU3', '5VMG', 'GY7R', 'V4J9', 'EDG6', 'BG89', 'RZK8', 'XK8M',
  'E96M', 'M2W3', 'B6BR', '9EST', 'TW9H', 'F7YR', 'K8JD', 'PVZ3',
  'QY4W', 'TH8Q', 'FWP4', '6UP2', '3KKH', '7VCY', 'Z4JM', 'JP4N',
  'SPR2', '3DN2', 'V2TV', 'R5VD', 'HY8H', '9RRN', 'XAN4', '9ZSH',
  'FW68', 'VPV9', '6D9X', 'V6CP', 'GN4V', '7JQR', 'X6PF', '9VED',
  'U4H4', 'Z5F9', 'P7SD', '8MTZ', 'SAC4', 'F2WZ', 'C9AM', 'S8P8',
  'NZ9H', 'EW3R', 'U9GM', 'CYC5', 'F45U', 'MRZ6', 'QCQ9', 'GW57',
  '8D6C', 'RY2J', 'DM5N', 'AM8X', 'S3BU', 'V8JC', 'UWH8', '9VE3',
  '4PYY', '5KM2', 'WX3X', 'XPK3', 'JU4Q', 'TVA4', 'JJ2S', 'J8EH',
  'D9DH', '8QMQ', 'V7CA', 'ZDU3', 'Y37U', 'Q3KY', 'S9RF', '8HN5',
  'G6QV', 'UK8R', 'Z4TQ', 'XTK4', 'JZE3', 'U9VW', 'TKW3', 'C6UH',
  'S8VV', 'Q4D8', '9KXF', 'W3NY', '73VV', 'CW7N', 'B2SE', 'FCX7',
  '2STG', 'M3NX', '5HBE', '8AKW', '8XA9', '7HQY', 'FXB4', 'UEN4',
  'XB4F', 'D9RT', 'KJY8', '7TEA', '7CNE', 'MY8V', 'UU9T', '5XQ2',
  'GA5B', '8CMC', 'U6VM', 'R5HM', 'A3Q7', 'MM92', 'PFW4', '7TPS',
  'N3AT', 'H8MV', '8MSC', 'Q32Y', '9JYD', 'RMJ3', 'AUZ2', 'R3EP',
] as const;

export const SERVER_ACCESS_CODE_SET: ReadonlySet<string> = new Set(SERVER_ACCESS_CODES_192);

export function normalizeServerAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

