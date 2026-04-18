import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { rawCoinPokerFeed } from "../data/mock-feeds.js";
import { buildTournament } from "./utils.js";

const sundaySpecialsUrl = "https://coinpoker.com/tournaments/sunday-specials/";
const sundayPkosUrl = "https://coinpoker.com/tournaments/sunday-pkos/";
const bigBangsUrl = "https://coinpoker.com/tournaments/big-bangs/";
const coinPokerGraphqlUrl = "https://public-api.coinpoker.ai/graphql/v2/listing";
const coinPokerDesktopCacheDir = path.join(os.homedir(), "Library/Application Support/CoinPoker/Cache/Cache_Data");
const coinPokerAppVersion = "1.0.45";
const coinPokerDesktopBuckets = ["ANNOUNCED", "STARTING_NEXT", "STARTING_LATER", "STARTED", "LATE_REG", "REGISTERED"];
const coinPokerDesktopQuery = `
  query ListTournaments($params: ListTournamentsRequestParams) {
    listTournaments(params: $params) {
      tournamentList {
        ANNOUNCED { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
        STARTING_NEXT { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
        STARTING_LATER { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
        STARTED { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
        LATE_REG { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
        REGISTERED { tourneyId tourneyName startTime playerCount status winAmount bountyTournament }
      }
    }
  }
`;

let cache = {
  expiresAt: 0,
  tournaments: null
};

const lobbyCorrections = new Map([
  [
    "nemesis",
    {
      name: "Nemesis",
      buyInUsd: 5200,
      guaranteeUsd: 100000,
      correctionSource: "CoinPoker newsletter"
    }
  ],
  [
    "falcon",
    {
      name: "Falcon",
      buyInUsd: 1050,
      correctionSource: "CoinPoker newsletter"
    }
  ],
  [
    "sunday main event hr",
    {
      name: "Sunday Main Event HR",
      buyInUsd: 530,
      correctionSource: "CoinPoker newsletter"
    }
  ],
  [
    "sunday vulture plo",
    {
      name: "Sunday Vulture PLO",
      buyInUsd: 2100,
      guaranteeUsd: 40000,
      correctionSource: "CoinPoker lobby screenshot"
    }
  ],
  [
    "wrap plo hr",
    {
      name: "Big Wrap PLO Highroller",
      buyInUsd: 5200,
      guaranteeUsd: 20000,
      correctionSource: "CoinPoker lobby screenshot"
    }
  ]
]);

function getFallbackCoinPokerTournaments() {
  return rawCoinPokerFeed.map((event) =>
    buildTournament({
      id: event.id,
      site: "CoinPoker",
      name: event.title,
      gameType: event.game,
      buyInUsd: event.buyInUsd,
      guaranteeUsd: event.guaranteeUsd,
      entries: event.players,
      startTime: event.startsAt,
      speed: event.speed,
      format: event.tag,
      lateRegMinutes: event.lateRegMinutes,
      source: "mock"
    })
  );
}

function decodeHtml(value) {
  return value
    .replace(/&#8211;/g, "-")
    .replace(/&#8217;/g, "'")
    .replace(/&#038;/g, "&")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(value) {
  return decodeHtml(value.replace(/<[^>]+>/g, " "));
}

function parseMoney(value) {
  const numeric = Number(value.replace(/[^0-9.]/g, ""));
  return Number.isFinite(numeric) ? numeric : 0;
}

function inferGameType(name) {
  const haystack = name.toUpperCase();
  return haystack.includes("PLO") || haystack.includes("OMAHA") ? "PLO" : "NLHE";
}

function inferSpeed(name) {
  const haystack = name.toUpperCase();

  if (haystack.includes("HYPER")) {
    return "Hyper";
  }

  if (haystack.includes("TURBO") || haystack.includes("RAPIDO")) {
    return "Turbo";
  }

  return "Regular";
}

function inferFormat(name) {
  const haystack = name.toUpperCase();

  if (/\bSEATS?\s+TO\b/.test(haystack)) {
    return "Satellite";
  }

  if (haystack.includes("PKO")) {
    return "PKO";
  }

  if (haystack.includes("6-MAX")) {
    return "6-Max";
  }

  return "Freezeout";
}

function extractBuyInFromName(name) {
  const match = name.match(/₮\s*([\d,.]+(?:\.\d+)?)/u);

  if (!match) {
    return 0;
  }

  return parseMoney(match[1]);
}

function stripLeadingBuyIn(name) {
  return name.replace(/^₮\s*[\d,.]+(?:\.\d+)?\s*/u, "").trim();
}

function toDesktopTournamentModel(event, bucket) {
  const cleanName = stripLeadingBuyIn(event.tourneyName);

  return buildTournament({
    id: `coinpoker-live-${event.tourneyId}`,
    site: "CoinPoker",
    name: cleanName,
    gameType: inferGameType(cleanName),
    buyInUsd: extractBuyInFromName(event.tourneyName),
    guaranteeUsd: Number.isFinite(event.winAmount) ? event.winAmount : 0,
    entries: Number.isFinite(event.playerCount) ? event.playerCount : null,
    startTime: new Date(event.startTime).toISOString(),
    speed: inferSpeed(cleanName),
    format: inferFormat(cleanName),
    lateRegMinutes: null,
    details: {
      bucket,
      status: event.status,
      bountyTournament: Boolean(event.bountyTournament)
    },
    source: "live-desktop"
  });
}

async function getLatestCoinPokerFirebaseToken() {
  const entries = await fs.readdir(coinPokerDesktopCacheDir, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const fullPath = path.join(coinPokerDesktopCacheDir, entry.name);
        const stats = await fs.stat(fullPath);
        return {
          fullPath,
          mtimeMs: stats.mtimeMs
        };
      })
  );

  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const file of files.slice(0, 150)) {
    const text = await fs.readFile(file.fullPath, "latin1");
    const match = text.match(/firebase_token=([^&\s]+)&source=/);

    if (match) {
      return match[1];
    }
  }

  throw new Error("No CoinPoker desktop Firebase token found");
}

async function getCoinPokerDesktopTournaments() {
  const token = await getLatestCoinPokerFirebaseToken();
  const response = await fetch(coinPokerGraphqlUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "App-Version": coinPokerAppVersion,
      "User-Agent": `CoinPoker/${coinPokerAppVersion}`
    },
    body: JSON.stringify({
      query: coinPokerDesktopQuery,
      variables: {
        params: {
          lobbyType: "TOURNAMENT",
          tab: "ALL",
          sortBy: "TIME_ASC"
        }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`CoinPoker desktop listing failed with ${response.status}`);
  }

  const payload = await response.json();
  const tournamentList = payload?.data?.listTournaments?.tournamentList;

  if (!tournamentList) {
    throw new Error("CoinPoker desktop listing returned no tournament data");
  }

  const tournaments = coinPokerDesktopBuckets.flatMap((bucket) =>
    (tournamentList[bucket] || []).map((event) => toDesktopTournamentModel(event, bucket))
  );

  if (!tournaments.length) {
    throw new Error("CoinPoker desktop listing was empty");
  }

  return tournaments.sort((a, b) => a.startTimestamp - b.startTimestamp);
}

function nextSundayUtcAt(timeText) {
  const now = new Date();
  const nowUtcDay = now.getUTCDay();
  const daysUntilSunday = (7 - nowUtcDay) % 7;
  const [hourText, minuteText] = timeText.split(":");

  const candidate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysUntilSunday,
      Number(hourText),
      Number(minuteText),
      0
    )
  );

  if (candidate.getTime() <= now.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 7);
  }

  return candidate.toISOString();
}

function nextUtcWeekdayAt(weekday, timeText) {
  const now = new Date();
  const nowUtcDay = now.getUTCDay();
  let daysUntil = (weekday - nowUtcDay + 7) % 7;
  const [hourText, minuteText] = timeText.split(":");

  const candidate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysUntil,
      Number(hourText),
      Number(minuteText),
      0
    )
  );

  if (candidate.getTime() <= now.getTime()) {
    daysUntil += 7;
    candidate.setUTCDate(candidate.getUTCDate() + 7);
  }

  return candidate.toISOString();
}

function upcomingUtcWeekdayOccurrences(timeText, weekdays) {
  return weekdays
    .map((weekday) => nextUtcWeekdayAt(weekday, timeText))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
}

function parseTableRows(html) {
  return [...html.matchAll(/<tbody[^>]*>([\s\S]*?)<\/tbody>/g)].flatMap(([, body]) =>
    [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, rowHtml]) =>
      [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((match) => stripTags(match[1]))
    )
  );
}

function normalizeSpecialsRows(rows) {
  return rows
    .map((cells, index) => {
      if (cells.length === 5 && /^\d{1,2}:\d{2}$/.test(cells[2]) && cells[3].startsWith("$") && cells[4].startsWith("$")) {
        return {
          id: `coinpoker-specials-${index + 1}`,
          name: cells[0],
          time: cells[2],
          buyInUsd: parseMoney(cells[3]),
          guaranteeUsd: parseMoney(cells[4]),
          coinAwarded: cells[1]
        };
      }

      if (cells.length === 4 && /^\d{1,2}:\d{2}$/.test(cells[1]) && cells[2].startsWith("$") && cells[3].startsWith("$")) {
        return {
          id: `coinpoker-specials-${index + 1}`,
          name: cells[0],
          time: cells[1],
          buyInUsd: parseMoney(cells[2]),
          guaranteeUsd: parseMoney(cells[3])
        };
      }

      return null;
    })
    .filter(Boolean);
}

function normalizePkoRows(rows) {
  return rows
    .map((cells, index) => {
      if (cells.length !== 3 || !/^\d{1,2}:\d{2}$/.test(cells[1]) || !cells[2].startsWith("$")) {
        return null;
      }

      return {
        id: `coinpoker-pko-${index + 1}`,
        name: cells[0],
        time: cells[1],
        buyInUsd: parseMoney(cells[2]),
        guaranteeUsd: null
      };
    })
    .filter(Boolean);
}

function normalizeBigBangRows(rows) {
  return rows
    .map((cells, index) => {
      if (cells.length !== 3 || !cells[1].startsWith("₮") || !/^\d{1,2}:\d{2}$/.test(cells[2])) {
        return null;
      }

      return {
        id: `coinpoker-bigbang-${index + 1}`,
        name: cells[0],
        time: cells[2],
        buyInUsd: parseMoney(cells[1]),
        guaranteeUsd: 0,
        recurringWeekdays: [1, 2, 3, 4, 5]
      };
    })
    .filter(Boolean);
}

function dedupeEvents(events) {
  const byKey = new Map();

  for (const event of events) {
    const key = `${event.name.toLowerCase()}|${event.time}|${event.buyInUsd}`;
    const existing = byKey.get(key);

    if (!existing) {
      byKey.set(key, event);
      continue;
    }

    byKey.set(key, {
      ...existing,
      guaranteeUsd: existing.guaranteeUsd ?? event.guaranteeUsd,
      coinAwarded: existing.coinAwarded || event.coinAwarded
    });
  }

  return [...byKey.values()];
}

function applyLobbyCorrections(event) {
  const correction = lobbyCorrections.get(event.name.toLowerCase());

  if (!correction) {
    return event;
  }

  return {
    ...event,
    ...correction
  };
}

function toTournamentModel(event) {
  const corrected = applyLobbyCorrections(event);

  return buildTournament({
    id: corrected.id,
    site: "CoinPoker",
    name: corrected.name,
    gameType: inferGameType(corrected.name),
    buyInUsd: corrected.buyInUsd,
    guaranteeUsd: corrected.guaranteeUsd ?? 0,
    entries: null,
    startTime: nextSundayUtcAt(corrected.time),
    speed: inferSpeed(corrected.name),
    format: inferFormat(corrected.name),
    lateRegMinutes: null,
    coinAwarded: corrected.coinAwarded || null,
    correctionSource: corrected.correctionSource || null,
    source: "live"
  });
}

function toRecurringTournamentModels(event) {
  const corrected = applyLobbyCorrections(event);

  return upcomingUtcWeekdayOccurrences(corrected.time, corrected.recurringWeekdays).map((startTime, index) =>
    buildTournament({
      id: `${corrected.id}-${index + 1}`,
      site: "CoinPoker",
      name: corrected.name,
      gameType: inferGameType(corrected.name),
      buyInUsd: corrected.buyInUsd,
      guaranteeUsd: corrected.guaranteeUsd ?? 0,
      entries: null,
      startTime,
      speed: inferSpeed(corrected.name),
      format: inferFormat(corrected.name),
      lateRegMinutes: null,
      coinAwarded: corrected.coinAwarded || null,
      correctionSource: corrected.correctionSource || null,
      source: "live"
    })
  );
}

export async function getCoinPokerTournaments() {
  if (cache.tournaments && cache.expiresAt > Date.now()) {
    return cache.tournaments;
  }

  try {
    const tournaments = await getCoinPokerDesktopTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 5 * 60 * 1000
    };
    return tournaments;
  } catch {
    // Fall through to public-page parsing when the local desktop session is unavailable.
  }

  try {
    const [specialsResponse, pkosResponse, bigBangsResponse] = await Promise.all([
      fetch(sundaySpecialsUrl, { headers: { "User-Agent": "PokerTournamentAggregator/0.1" } }),
      fetch(sundayPkosUrl, { headers: { "User-Agent": "PokerTournamentAggregator/0.1" } }),
      fetch(bigBangsUrl, { headers: { "User-Agent": "PokerTournamentAggregator/0.1" } })
    ]);

    if (!specialsResponse.ok || !pkosResponse.ok || !bigBangsResponse.ok) {
      throw new Error("CoinPoker schedule request failed");
    }

    const [specialsHtml, pkosHtml, bigBangsHtml] = await Promise.all([
      specialsResponse.text(),
      pkosResponse.text(),
      bigBangsResponse.text()
    ]);
    const specials = normalizeSpecialsRows(parseTableRows(specialsHtml));
    const pkos = normalizePkoRows(parseTableRows(pkosHtml));
    const bigBangs = normalizeBigBangRows(parseTableRows(bigBangsHtml));
    const tournaments = [
      ...dedupeEvents([...specials, ...pkos]).map(toTournamentModel),
      ...bigBangs.flatMap(toRecurringTournamentModels)
    ];

    if (!tournaments.length) {
      throw new Error("CoinPoker parser returned no tournaments");
    }

    cache = {
      tournaments,
      expiresAt: Date.now() + 10 * 60 * 1000
    };

    return tournaments;
  } catch {
    const tournaments = getFallbackCoinPokerTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    return tournaments;
  }
}
