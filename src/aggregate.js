import { getAcrTournaments } from "./adapters/acr.js";
import { getBetOnlineTournaments } from "./adapters/betonline.js";
import { getCoinPokerTournaments } from "./adapters/coinpoker.js";
import { getIgnitionTournaments } from "./adapters/ignition.js";
import { getMassivTournaments } from "./adapters/massiv.js";

export async function getTournaments() {
  return [
    ...(await getCoinPokerTournaments()),
    ...(await getMassivTournaments()),
    ...(await getIgnitionTournaments()),
    ...(await getBetOnlineTournaments()),
    ...(await getAcrTournaments())
  ].sort((a, b) => a.startTimestamp - b.startTimestamp);
}

export async function getFilters() {
  const tournaments = await getTournaments();
  const unique = (key) => [...new Set(tournaments.map((event) => event[key]))].sort();

  return {
    sites: unique("site"),
    sources: unique("source"),
    gameTypes: unique("gameType"),
    speeds: unique("speed"),
    formats: unique("format"),
    buyIn: {
      min: Math.min(...tournaments.map((event) => event.buyInUsd)),
      max: Math.max(...tournaments.map((event) => event.buyInUsd))
    }
  };
}
