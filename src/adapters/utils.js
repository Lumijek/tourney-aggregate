export function buildTournament(input) {
  const valueScore = input.guaranteeUsd / Math.max(input.buyInUsd, 1);
  const hasEntries = Number.isFinite(input.entries);
  const estimatedOverlay = hasEntries
    ? Math.max(0, input.guaranteeUsd - input.buyInUsd * input.entries)
    : null;

  return {
    ...input,
    startTimestamp: new Date(input.startTime).getTime(),
    valueScore: Number(valueScore.toFixed(1)),
    estimatedOverlay
  };
}
