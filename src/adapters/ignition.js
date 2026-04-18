import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { rawIgnitionFeed } from "../data/mock-feeds.js";
import { buildTournament } from "./utils.js";

const ignitionScheduledUrl = "https://games.ignitioncasino.eu/pokerapi/tournaments/filter?playMode=all&gameFormat=scheduled";
const ignitionFreshnessWindowMs = 72 * 60 * 60 * 1000;
const ignitionCacheDir = path.join(
  os.homedir(),
  "Library/Application Support/ignitioncasino-eu-poker/v15.3.2/Partitions/beatrixlogin1/Cache"
);

let cache = {
  expiresAt: 0,
  tournaments: null
};

function getFallbackIgnitionTournaments() {
  return rawIgnitionFeed.map((event) =>
    buildTournament({
      id: event.code,
      site: "Ignition",
      name: event.displayName,
      gameType: event.category === "NLH" ? "NLHE" : event.category,
      buyInUsd: event.buyIn,
      guaranteeUsd: event.guarantee,
      entries: event.entries,
      startTime: event.kickoff,
      speed: event.pace,
      format: event.flags[0] || "Freezeout",
      lateRegMinutes: event.lateRegistration,
      source: "mock"
    })
  );
}

function parseGuaranteedAmount(name) {
  const guaranteedMatch = name.match(/\$(\d[\d,]*(?:\.\d+)?)\s+(?:Guaranteed|Gtd)\b/i);

  if (guaranteedMatch) {
    return Number(guaranteedMatch[1].replace(/,/g, ""));
  }

  const freerollMatch = name.match(/Weekly\s+\$(\d[\d,]*(?:\.\d+)?)\b/i);
  return freerollMatch ? Number(freerollMatch[1].replace(/,/g, "")) : 0;
}

function inferGameType(gameType) {
  switch (gameType) {
    case "omaha":
      return "PLO";
    case "omahahl":
      return "PLO8";
    default:
      return "NLHE";
  }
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

function inferFormat(event) {
  const name = event.tournamentName.toUpperCase();
  const typeSet = new Set(event.tournamentType || []);

  if (typeSet.has("satellite") || name.includes("SATELLITE")) {
    return "Satellite";
  }

  if (name.includes("PKO") || name.includes("KNOCKOUT")) {
    return "PKO";
  }

  if (event.maxReentries) {
    return "Re-entry";
  }

  if (typeSet.has("special")) {
    return "Special";
  }

  return "Freezeout";
}

function getTotalBuyIn(event) {
  return ((event.buyinAmount || 0) + (event.buyinFeeAmount || 0)) / 100;
}

function getLateRegMinutes(event) {
  if (!event.lateRegistrationEnd) {
    return null;
  }

  const start = new Date(event.start).getTime();
  const end = new Date(event.lateRegistrationEnd).getTime();

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }

  return Math.round((end - start) / 60000);
}

function toTournamentModel(event) {
  return buildTournament({
    id: `ignition-${event.tournamentId}`,
    site: "Ignition",
    name: event.tournamentName,
    gameType: inferGameType(event.gameType),
    buyInUsd: getTotalBuyIn(event),
    guaranteeUsd: parseGuaranteedAmount(event.tournamentName),
    entries: event.players ?? null,
    startTime: new Date(event.start).toISOString(),
    speed: inferSpeed(event.tournamentName),
    format: inferFormat(event),
    lateRegMinutes: getLateRegMinutes(event),
    details: {
      status: event.status,
      maxPlayers: event.maxPlayers,
      limit: event.limit,
      tournamentType: event.tournamentType || []
    },
    source: "live-desktop-cache"
  });
}

async function getLatestCachedScheduleFile() {
  const entries = await fs.readdir(ignitionCacheDir, { withFileTypes: true });
  const candidates = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith("_0")) {
      continue;
    }

    const fullPath = path.join(ignitionCacheDir, entry.name);
    const contents = await fs.readFile(fullPath);

    if (!contents.includes(Buffer.from(ignitionScheduledUrl))) {
      continue;
    }

    const stats = await fs.stat(fullPath);
    candidates.push({
      fullPath,
      mtimeMs: stats.mtimeMs
    });
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

  if (!candidates.length) {
    throw new Error("No cached Ignition schedule response found");
  }

  return candidates[0];
}

function inflateCachedPayload(cacheFile) {
  const script = `
import json, zlib, sys
data = open(sys.argv[1], 'rb').read()
idx = data.find(b'\\x1f\\x8b\\x08')
if idx == -1:
    raise SystemExit('NO_GZIP')
text = zlib.decompressobj(16 + zlib.MAX_WBITS).decompress(data[idx:]).decode('utf-8', 'ignore')
print(text)
  `.trim();

  const text = execFileSync("python3", ["-c", script, cacheFile], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024
  });

  return JSON.parse(text);
}

async function fetchIgnitionLiveSchedule() {
  const response = await fetch(ignitionScheduledUrl, {
    headers: {
      Accept: "application/json",
      "User-Agent": "PokerTournamentAggregator/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Ignition live schedule failed with ${response.status}`);
  }

  return response.json();
}

async function getIgnitionLiveTournaments() {
  let payload;

  try {
    payload = await fetchIgnitionLiveSchedule();
  } catch {
    const cachedFile = await getLatestCachedScheduleFile();

    if (Date.now() - cachedFile.mtimeMs > ignitionFreshnessWindowMs) {
      throw new Error("Ignition desktop cache is stale");
    }

    payload = inflateCachedPayload(cachedFile.fullPath);
  }

  const tournaments = payload
    .filter((event) => event.playMode === "real" && event.gameFormat === "scheduled")
    .map(toTournamentModel)
    .sort((a, b) => a.startTimestamp - b.startTimestamp);

  if (!tournaments.length) {
    throw new Error("Ignition schedule returned no tournaments");
  }

  return tournaments;
}

export async function getIgnitionTournaments() {
  if (cache.tournaments && cache.expiresAt > Date.now()) {
    return cache.tournaments;
  }

  try {
    const tournaments = await getIgnitionLiveTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 10 * 60 * 1000
    };
    return tournaments;
  } catch {
    const tournaments = getFallbackIgnitionTournaments();
    cache = {
      tournaments,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    return tournaments;
  }
}
