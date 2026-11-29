export function formatDateTime(iso: string | null): string | null {
  return iso ? new Date(iso).toLocaleString() : null;
}
