import { rawBetOnlineFeed } from "../data/mock-feeds.js";
import { buildTournament } from "./utils.js";

const betOnlinePokerUrl = "https://www.betonline.ag/poker";

let cache = {
  expiresAt: 0,
  tournaments: null
};

function getFallbackBetOnlineTournaments() {
  return rawBetOnlineFeed.map((event) =>
    buildTournament({
      id: event.key,
      site: "BetOnline",
      name: event.tournament_name,
      gameType: event.game_type,
      buyInUsd: event.price,
      guaranteeUsd: event.gtd,
      entries: event.registered,
      startTime: event.start_time,
      speed: event.blind_speed,
      format: event.style,
      lateRegMinutes: event.late_reg_open_for,
      source: "mock"
    })
  );
}

function parseMoney(value) {
  const numeric = Number(String(value).replace(/[^0-9.]/g, ""));
  return Number.isFinite(numeric) ? numeric : 0;
}

function inferGameType(value) {
  const haystack = value.toUpperCase();

  if (haystack.includes("OMAHA H/L")) {
    return "PLO8";
  }

  if (haystack.includes("OMAHA")) {
    return "PLO";
  }

  return "NLHE";
}

function inferSpeed(name) {
  const haystack = name.toUpperCase();

  if (haystack.includes("HYPER")) {
    return "Hyper";
  }

  if (haystack.includes("TURBO")) {
    return "Turbo";
  }

  return "Regular";
}

function inferFormat(name, sectionTitle) {
  const haystack = `${sectionTitle} ${name}`.toUpperCase();

  if (haystack.includes("PKO") || haystack.includes("BOUNTY")) {
    return "PKO";
  }

  if (haystack.includes("SATELLITE") || haystack.includes("SEATS TO")) {
    return "Satellite";
  }

  if (haystack.includes("REBUY") || haystack.includes("R/A")) {
    return "Rebuy";
  }

  if (haystack.includes("ADDON")) {
    return "Rebuy";
  }

  return "Freezeout";
}

function normalizeTime(timeText) {
  return timeText.replace(/\s+/g, " ").trim().toUpperCase();
}

function getSectionWeekdays(sectionTitle) {
  const title = sectionTitle.toUpperCase();

  if (title.includes("SUNDAY")) {
    return [0];
  }

  if (title.includes("WEEK DAY")) {
    return [1, 2, 3, 4, 5];
  }

  return [0, 1, 2, 3, 4, 5, 6];
}

function nextEasternOccurrence(timeText, allowedWeekdays) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const weekdayMap = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };
  const nowEasternWeekday = weekdayMap[values.weekday];
  const [clock, meridiem] = normalizeTime(timeText).split(" ");
  let [hour, minute, second] = clock.split(":").map(Number);

  if (meridiem === "PM" && hour !== 12) {
    hour += 12;
  }

  if (meridiem === "AM" && hour === 12) {
    hour = 0;
  }

  for (let offset = 0; offset <= 7; offset += 1) {
    const weekday = (nowEasternWeekday + offset) % 7;

    if (!allowedWeekdays.includes(weekday)) {
      continue;
    }

    const candidate = new Date(
      Date.UTC(
        Number(values.year),
        Number(values.month) - 1,
        Number(values.day) + offset,
        hour + 4,
        minute,
        second || 0
      )
    );

    if (candidate.getTime() > now.getTime()) {
      return candidate.toISOString();
    }
  }

  return now.toISOString();
}

function sectionRowToTournament(sectionTitle, row, index) {
  const match = row.match(
    /^(\d{1,2}:\d{2}(?::\d{2})?\s*[AP]M)\s+(.+?)\s+\$([0-9,.]+)\s+\$([0-9,.]+)(?:\s+(.+))?$/
  );

  if (!match) {
    return null;
  }

  const [, timeText, name, buyInText, guaranteeText, trailingGame = "Hold'em NL"] = match;
  const cleanName = name.replace(/\s+/g, " ").trim();
  const gameText = trailingGame.replace(/\s+/g, " ").trim();

  return buildTournament({
    id: `betonline-${sectionTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${index + 1}`,
    site: "BetOnline",
    name: cleanName,
    gameType: inferGameType(gameText),
    buyInUsd: parseMoney(buyInText),
    guaranteeUsd: parseMoney(guaranteeText),
    entries: null,
    startTime: nextEasternOccurrence(timeText, getSectionWeekdays(sectionTitle)),
    speed: inferSpeed(cleanName),
    format: inferFormat(cleanName, sectionTitle),
    lateRegMinutes: null,
    details: {
      section: sectionTitle,
      game: gameText
    },
    source: "live-official-page"
  });
}

function extractSectionRows(html, sectionTitle) {
  const escapedTitle = sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sectionPattern = new RegExp(`####\\s+${escapedTitle}([\\s\\S]*?)(?:####\\s+|$)`, "i");
  const sectionMatch = html.match(sectionPattern);

  if (!sectionMatch) {
    return [];
  }

  return sectionMatch[1]
    .split("\n")
    .map((line) => line.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => /^\d{1,2}:\d{2}/.test(line));
}

async function getBetOnlineLiveTournaments() {
  const response = await fetch(betOnlinePokerUrl, {
    headers: {
      Accept: "text/html",
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36"
    }
  });

  if (!response.ok) {
    throw new Error(`BetOnline official page failed with ${response.status}`);
  }

  const html = await response.text();
  const sections = [
    "Sunday Majors",
    "Week Days",
    "Progressive Bounties",
    "Daily Turbos",
    "Tourney Money Builders",
    "Sunday Warm Up",
    "Operation Omaha"
  ];

  const tournaments = sections.flatMap((sectionTitle) =>
    extractSectionRows(html, sectionTitle)
      .map((row, index) => sectionRowToTournament(sectionTitle, row, index))
      .filter(Boolean)
  );

  if (!tournaments.length) {
    throw new Error("BetOnline official page parser returned no tournaments");
  }

  return tournaments.sort((a, b) => a.startTimestamp - b.startTimestamp);
}

export async function getBetOnlineTournaments() {
  if (cache.tournaments && cache.expiresAt > Date.now()) {
    return cache.tournaments;
  }

  try {
    const tournaments = await getBetOnlineLiveTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 30 * 60 * 1000
    };
    return tournaments;
  } catch {
    const tournaments = getFallbackBetOnlineTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    return tournaments;
  }
}
