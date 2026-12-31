export function extractBearerToken(header: string | null): string {
  return (header || '').replace(/^Bearer\s+/i, '').trim();
}
