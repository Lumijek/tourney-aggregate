const now = new Date("2026-04-17T18:00:00.000Z");

function isoFromNow(hoursAhead) {
  return new Date(now.getTime() + hoursAhead * 60 * 60 * 1000).toISOString();
}

export const rawCoinPokerFeed = [
  {
    id: "cp-501",
    title: "Crypto Moon PKO",
    game: "NLHE",
    buyInUsd: 55,
    guaranteeUsd: 6000,
    players: 142,
    startsAt: isoFromNow(0.75),
    speed: "Turbo",
    tag: "Bounty",
    lateRegMinutes: 110
  },
  {
    id: "cp-502",
    title: "Sunday Stack Builder",
    game: "PLO",
    buyInUsd: 109,
    guaranteeUsd: 15000,
    players: 58,
    startsAt: isoFromNow(3.25),
    speed: "Regular",
    tag: "Deepstack",
    lateRegMinutes: 150
  },
  {
    id: "cp-503",
    title: "Micro Crypto Splash",
    game: "NLHE",
    buyInUsd: 11,
    guaranteeUsd: 1250,
    players: 233,
    startsAt: isoFromNow(5.5),
    speed: "Hyper",
    tag: "Rebuy",
    lateRegMinutes: 80
  }
];

export const rawMassivFeed = [
  {
    tournamentId: "msv-801",
    name: "Massiv Warmup",
    variant: "Hold'em",
    entry_fee: 16.5,
    guaranteed_prize: 3000,
    field_size: 91,
    scheduled_start: isoFromNow(1.5),
    structure: "Regular",
    format: "Freezeout",
    late_reg: 90
  },
  {
    tournamentId: "msv-802",
    name: "Massiv Night Turbo",
    variant: "Hold'em",
    entry_fee: 33,
    guaranteed_prize: 5000,
    field_size: 120,
    scheduled_start: isoFromNow(4.5),
    structure: "Turbo",
    format: "PKO",
    late_reg: 100
  },
  {
    tournamentId: "msv-803",
    name: "Omaha Value Rush",
    variant: "Omaha",
    entry_fee: 22,
    guaranteed_prize: 2000,
    field_size: 64,
    scheduled_start: isoFromNow(8),
    structure: "Regular",
    format: "Freezeout",
    late_reg: 120
  }
];

export const rawIgnitionFeed = [
  {
    code: "ign-3101",
    displayName: "$12 Lucky 7s",
    category: "NLH",
    buyIn: 12,
    guarantee: 777,
    entries: 67,
    kickoff: isoFromNow(0.4),
    pace: "Turbo",
    flags: ["Re-entry"],
    lateRegistration: 60
  },
  {
    code: "ign-3102",
    displayName: "$109 Main Event",
    category: "NLH",
    buyIn: 109,
    guarantee: 12000,
    entries: 201,
    kickoff: isoFromNow(2.25),
    pace: "Regular",
    flags: ["Deepstack"],
    lateRegistration: 150
  },
  {
    code: "ign-3103",
    displayName: "$33 Bounty Hunter",
    category: "PLO",
    buyIn: 33,
    guarantee: 3000,
    entries: 88,
    kickoff: isoFromNow(6.25),
    pace: "Turbo",
    flags: ["PKO"],
    lateRegistration: 90
  }
];

export const rawBetOnlineFeed = [
  {
    key: "bol-210",
    tournament_name: "The Daily Cub3d",
    game_type: "NLHE",
    price: 27.5,
    gtd: 2500,
    registered: 95,
    start_time: isoFromNow(1),
    blind_speed: "Regular",
    style: "Freezeout",
    late_reg_open_for: 90
  },
  {
    key: "bol-211",
    tournament_name: "Sunday Heater",
    game_type: "NLHE",
    price: 215,
    gtd: 25000,
    registered: 81,
    start_time: isoFromNow(7),
    blind_speed: "Regular",
    style: "Deepstack",
    late_reg_open_for: 180
  },
  {
    key: "bol-212",
    tournament_name: "PLO Knockout",
    game_type: "PLO",
    price: 55,
    gtd: 4000,
    registered: 52,
    start_time: isoFromNow(9.5),
    blind_speed: "Turbo",
    style: "PKO",
    late_reg_open_for: 100
  }
];

export const rawAcrFeed = [
  {
    eventId: "acr-9001",
    title: "Venom Step 1",
    pokerGame: "NLHE",
    buyin: 66,
    guaranteeAmount: 10000,
    entrants: 175,
    startDateTime: isoFromNow(0.2),
    blindLevel: "Turbo",
    formatName: "Satellite",
    lateRegMinutes: 75
  },
  {
    eventId: "acr-9002",
    title: "Tuesday Crusher",
    pokerGame: "NLHE",
    buyin: 44,
    guaranteeAmount: 5000,
    entrants: 144,
    startDateTime: isoFromNow(3.75),
    blindLevel: "Regular",
    formatName: "PKO",
    lateRegMinutes: 120
  },
  {
    eventId: "acr-9003",
    title: "Omaha Masters",
    pokerGame: "PLO",
    buyin: 109,
    guaranteeAmount: 7500,
    entrants: 73,
    startDateTime: isoFromNow(10.5),
    blindLevel: "Regular",
    formatName: "Freezeout",
    lateRegMinutes: 150
  }
];
