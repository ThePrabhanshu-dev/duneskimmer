// Formatting helpers shared by HUD, screens and result cards.

const SCORE_FORMAT = new Intl.NumberFormat('en-US');

export function formatScore(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return SCORE_FORMAT.format(safe);
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatDistance(metres: number): string {
  const safe = Number.isFinite(metres) ? Math.max(0, Math.round(metres)) : 0;
  return `${SCORE_FORMAT.format(safe)} m`;
}

export function formatPercent(ratio: number): string {
  const safe = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  return `${Math.round(safe * 100)}%`;
}

export function padTrail(index: number): string {
  return String(index + 1).padStart(2, '0');
}
