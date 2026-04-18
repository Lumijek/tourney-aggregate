import { rawMassivFeed } from "../data/mock-feeds.js";
import { buildTournament } from "./utils.js";

const massivCsvUrl =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vSX8ZnWPfsJjPadXrkxDdjtdE_bu4TkLgGUVsbffapSh_msCyY_KXzVYVW12Ii0FQAcYMqgM4njVQpC/pub?gid=0&single=true&output=csv";
const weekdayOrder = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
const timezone = "America/Los_Angeles";

let cache = {
  expiresAt: 0,
  tournaments: null
};

function getFallbackMassivTournaments() {
  return rawMassivFeed.map((event) =>
    buildTournament({
      id: event.tournamentId,
      site: "Massiv Union",
      name: event.name,
      gameType: event.variant === "Hold'em" ? "NLHE" : "PLO",
      buyInUsd: event.entry_fee,
      guaranteeUsd: event.guaranteed_prize,
      entries: event.field_size,
      startTime: event.scheduled_start,
      speed: event.structure,
      format: event.format,
      lateRegMinutes: event.late_reg,
      source: "mock"
    })
  );
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += char;
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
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

  const baseDate = zonedTimeToUtc(
    Number(nowParts.year),
    Number(nowParts.month),
    Number(nowParts.day),
    0,
    0,
    timezone
  );

  const targetDate = addDays(baseDate, offset);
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

function inferGameType(text) {
  const upper = text.toUpperCase();
  if (upper.includes("BIG O") || upper.includes("PLO") || upper.includes("OMAHA")) {
    return "PLO";
  }
  return "NLHE";
}

function inferFormat(text) {
  const upper = text.toUpperCase();

  if (upper.includes("FREEROLL")) {
    return "Freeroll";
  }

  if (upper.includes("SATELLITE") || upper.includes("STEP TO")) {
    return "Satellite";
  }

  if (upper.includes("MYSTERY")) {
    return "Mystery";
  }

  if (upper.includes("PKO") || upper.includes("?B")) {
    return "PKO";
  }

  if (upper.includes("SURVIVOR")) {
    return "Survivor";
  }

  return "Freezeout";
}

function inferSpeed(text) {
  const upper = text.toUpperCase();

  if (upper.includes("TURBO") || upper.includes("MADNESS") || upper.includes("BUZZER BEATER")) {
    return "Turbo";
  }

  if (upper.includes("HYPER")) {
    return "Hyper";
  }

  return "Regular";
}

function parseBuyIn(text) {
  const match = text.match(/(?:^|\()([\d.]+)\+([\d.]+)(?:\)|$)/);

  if (!match) {
    return 0;
  }

  return Number(match[1]) + Number(match[2]);
}

function parseGuarantee(text) {
  const match = text.match(/([\d,]+)\s*(?:GUARANTEE|GTD)/i);
  return match ? Number(match[1].replace(/,/g, "")) : 0;
}

function normalizeName(text) {
  return text
    .replace(/^\([\d.+]+\+[\d.]+\)\s*/, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCell(cell) {
  const lines = cell
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    return null;
  }

  const headline = lines[0];
  const detail = lines.slice(1).join(" ");

  return {
    raw: `${headline} ${detail}`.trim(),
    name: normalizeName(headline),
    buyInUsd: parseBuyIn(`${headline} ${detail}`),
    guaranteeUsd: parseGuarantee(detail || headline),
    gameType: inferGameType(headline),
    format: inferFormat(`${headline} ${detail}`),
    speed: inferSpeed(`${headline} ${detail}`)
  };
}

function parseWeekday(headerCell) {
  return (headerCell.match(/^[A-Za-z]+/) || [])[0] || null;
}

export async function getMassivTournaments() {
  if (cache.tournaments && cache.expiresAt > Date.now()) {
    return cache.tournaments;
  }

  try {
    const response = await fetch(massivCsvUrl, {
      headers: { "User-Agent": "PokerTournamentAggregator/0.1" }
    });

    if (!response.ok) {
      throw new Error(`Massiv Union schedule request failed with ${response.status}`);
    }

    const csv = await response.text();
    const rows = parseCsv(csv);
    const headerRow = rows[1];

    if (!headerRow) {
      throw new Error("Massiv Union CSV header row missing");
    }

    const weekdayColumns = headerRow
      .map((header, index) => ({ header, index, weekday: parseWeekday(header) }))
      .filter((column) => column.index >= 3 && column.weekday);

    const tournaments = rows
      .slice(2)
      .flatMap((row, rowIndex) => {
        const timeText = (row[2] || "").trim();

        if (!/^\d{1,2}:\d{2}:\d{2}$/.test(timeText)) {
          return [];
        }

        const time = timeText.slice(0, 5);

        return weekdayColumns
          .map((column) => {
            const parsed = parseCell(row[column.index] || "");

            if (!parsed || !parsed.name) {
              return null;
            }

            return buildTournament({
              id: `massiv-union-${column.weekday.toLowerCase()}-${rowIndex + 1}-${column.index}`,
              site: "Massiv Union",
              name: parsed.name,
              gameType: parsed.gameType,
              buyInUsd: parsed.buyInUsd,
              guaranteeUsd: parsed.guaranteeUsd,
              entries: null,
              startTime: nextOccurrenceForWeekday(column.weekday, time),
              speed: parsed.speed,
              format: parsed.format,
              lateRegMinutes: null,
              details: parsed.raw,
              source: "live"
            });
          })
          .filter(Boolean);
      })
      .filter((event) => event.startTimestamp >= Date.now());

    if (!tournaments.length) {
      throw new Error("Massiv Union parser returned no tournaments");
    }

    cache = {
      tournaments,
      expiresAt: Date.now() + 10 * 60 * 1000
    };

    return tournaments;
  } catch {
    const tournaments = getFallbackMassivTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    return tournaments;
  }
}
