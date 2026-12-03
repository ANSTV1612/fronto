export interface ClockSample {
  clientSend: number;
  serverTs: number;
  clientRecv: number;
}

/** offset tel que serverTime ≈ Date.now() + offset. Médiane pondérée par le RTT le plus faible. */
export function computeClockOffset(samples: ClockSample[]): { offset: number; rtt: number } | null {
  if (!samples.length) return null;
  const est = samples
    .map((s) => {
      const rtt = Math.max(0, s.clientRecv - s.clientSend);
      return { rtt, offset: s.serverTs - (s.clientSend + rtt / 2) };
    })
    .sort((a, b) => a.rtt - b.rtt);
  // On garde la meilleure moitié (RTT les plus bas), puis médiane des offsets.
  const best = est.slice(0, Math.max(1, Math.ceil(est.length / 2))).sort((a, b) => a.offset - b.offset);
  const mid = best[Math.floor(best.length / 2)]!;
  return { offset: Math.round(mid.offset), rtt: Math.round(est[0]!.rtt) };
}
