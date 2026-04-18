import { rawAcrFeed } from "../data/mock-feeds.js";
import { buildTournament } from "./utils.js";

const acrScheduleUrl = "https://www.acrpoker.eu/tournaments/tournament-schedule/";
const upcomingWindowHours = 24 * 7;
const weekdayOrder = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
const timezone = "America/New_York";

let cache = {
  expiresAt: 0,
  tournaments: null
};

function getFallbackAcrTournaments() {
  return rawAcrFeed.map((event) =>
    buildTournament({
      id: event.eventId,
      site: "ACR",
      name: event.title,
      gameType: event.pokerGame,
      buyInUsd: event.buyin,
      guaranteeUsd: event.guaranteeAmount,
      entries: event.entrants,
      startTime: event.startDateTime,
      speed: event.blindLevel,
      format: event.formatName,
      lateRegMinutes: event.lateRegMinutes,
      source: "mock"
    })
  );
}

function stripTags(value) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCurrency(value) {
  return Number(value.replace(/[^0-9.]/g, ""));
}

function inferGameType(name, detail) {
  const haystack = `${name} ${detail}`.toUpperCase();
  return haystack.includes("PLO") || haystack.includes("OMAHA") ? "PLO" : "NLHE";
}

function inferSpeed(name, detail) {
  const haystack = `${name} ${detail}`.toUpperCase();

  if (haystack.includes("SUPER HYPER")) {
    return "Hyper";
  }

  if (haystack.includes("HYPER")) {
    return "Hyper";
  }

  if (haystack.includes("TURBO") || haystack.includes("LIGHTNING")) {
    return "Turbo";
  }

  return "Regular";
}

function inferFormat(name, detail) {
  const haystack = `${name} ${detail}`.toUpperCase();

  if (haystack.includes("SATELLITE")) {
    return "Satellite";
  }

  if (haystack.includes("PKO") || haystack.includes("BOUNTY")) {
    return "PKO";
  }

  if (haystack.includes("FREEZEOUT")) {
    return "Freezeout";
  }

  if (haystack.includes("DEEP")) {
    return "Deepstack";
  }

  return "Freezeout";
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    weekday: "long"
  });

  return Object.fromEntries(
    formatter.formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
}

function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const zonedParts = getZonedParts(new Date(naiveUtc), timeZone);
  const zonedUtc = Date.UTC(
    Number(zonedParts.year),
    Number(zonedParts.month) - 1,
    Number(zonedParts.day),
    Number(zonedParts.hour),
    Number(zonedParts.minute),
    Number(zonedParts.second)
  );

  return new Date(naiveUtc - (zonedUtc - naiveUtc));
}

function addDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function nextOccurrenceForWeekday(targetWeekday, timeText) {
  const now = new Date();
  const nowParts = getZonedParts(now, timezone);
  const todayIndex = weekdayOrder.indexOf(nowParts.weekday);
  const targetIndex = weekdayOrder.indexOf(targetWeekday);
  let offset = targetIndex - todayIndex;

  if (offset < 0) {
    offset += 7;
  }

  const baseEtDate = zonedTimeToUtc(
    Number(nowParts.year),
    Number(nowParts.month),
    Number(nowParts.day),
    0,
    0,
    timezone
  );

  const targetDate = addDays(baseEtDate, offset);
  const targetParts = getZonedParts(targetDate, timezone);
  const [hourText, minuteText] = timeText.split(":");

  let candidate = zonedTimeToUtc(
    Number(targetParts.year),
    Number(targetParts.month),
    Number(targetParts.day),
    Number(hourText),
    Number(minuteText),
    timezone
  );

  if (candidate.getTime() <= now.getTime()) {
    candidate = addDays(candidate, 7);
  }

  return candidate.toISOString();
}

function parseAcrHtmlSchedule(html) {
  const now = Date.now();
  const cutoff = now + upcomingWindowHours * 60 * 60 * 1000;
  const tables = [
    ...html.matchAll(
      /<table id="tablepress-NewTournamentSchedule-([A-Za-z]+)"[\s\S]*?<tbody[^>]*>([\s\S]*?)<\/tbody>[\s\S]*?<\/table>/g
    )
  ];

  return tables.flatMap(([, day, body]) => {
    const rows = [...body.matchAll(/<tr[\s\S]*?>([\s\S]*?)<\/tr>/g)];

    return rows
      .map(([, rowHtml], index) => {
        const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((match) => stripTags(match[1]));

        if (cells.length < 4) {
          return null;
        }

        const [time, name, buyInText, detail] = cells;
        const guaranteeMatch = name.match(/\$([\d,]+(?:\.\d+)?)\s*GTD/i);

        return buildTournament({
          id: `acr-live-${day.toLowerCase()}-${index + 1}`,
          site: "ACR",
          name,
          gameType: inferGameType(name, detail),
          buyInUsd: parseCurrency(buyInText),
          guaranteeUsd: guaranteeMatch ? parseCurrency(guaranteeMatch[1]) : 0,
          entries: null,
          startTime: nextOccurrenceForWeekday(day, time),
          speed: inferSpeed(name, detail),
          format: inferFormat(name, detail),
          lateRegMinutes: null,
          details: detail,
          source: "live"
        });
      })
      .filter((event) => event && event.startTimestamp >= now && event.startTimestamp <= cutoff);
  });
}

export async function getAcrTournaments() {
  if (cache.tournaments && cache.expiresAt > Date.now()) {
    return cache.tournaments;
  }

  try {
    const response = await fetch(acrScheduleUrl, {
      headers: {
        "User-Agent": "PokerTournamentAggregator/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`ACR schedule request failed with ${response.status}`);
    }

    const html = await response.text();
    const tournaments = parseAcrHtmlSchedule(html);

    if (!tournaments.length) {
      throw new Error("ACR schedule parser returned no tournaments");
    }

    cache = {
      tournaments,
      expiresAt: Date.now() + 10 * 60 * 1000
    };

    return tournaments;
  } catch {
    const tournaments = getFallbackAcrTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    return tournaments;
  }
}
