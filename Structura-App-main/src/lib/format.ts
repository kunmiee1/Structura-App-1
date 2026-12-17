export function formatNaira(amount: number): string {
  const numeric = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₦${numeric.toLocaleString('en-NG')}`;
}

export function formatNairaCompact(amount: number): string {
  const numeric = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(numeric) >= 1_000_000) {
    return `₦${(numeric / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  }
  if (Math.abs(numeric) >= 1_000) {
    return `₦${Math.round(numeric / 1_000).toLocaleString('en-NG')}k`;
  }
  return `₦${Math.round(numeric).toLocaleString('en-NG')}`;
}
