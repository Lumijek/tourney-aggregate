const state = {
  tournaments: [],
  filters: null,
  sort: {
    key: "start",
    direction: "asc"
  },
  selected: {
    site: new Set(),
    game: new Set(),
    day: new Set(),
    speed: new Set(),
    format: new Set(),
    buyInTier: new Set()
  }
};

const elements = {
  site: document.querySelector("#site-filter"),
  game: document.querySelector("#game-filter"),
  day: document.querySelector("#day-filter"),
  speed: document.querySelector("#speed-filter"),
  format: document.querySelector("#format-filter"),
  buyInTier: document.querySelector("#buyin-tier-filter"),
  search: document.querySelector("#search-input"),
  buyInCap: document.querySelector("#buyin-cap-input"),
  guaranteeMin: document.querySelector("#guarantee-min-input"),
  overlayOnly: document.querySelector("#overlay-filter"),
  guaranteedOnly: document.querySelector("#guaranteed-only-filter"),
  body: document.querySelector("#results-body"),
  summary: document.querySelector("#summary-grid"),
  resultsMeta: document.querySelector("#results-meta"),
  liveCount: document.querySelector("#live-count"),
  liveSourceCount: document.querySelector("#live-source-count"),
  sitesCount: document.querySelector("#sites-count"),
  reset: document.querySelector("#reset-filters"),
  sortButtons: document.querySelectorAll("[data-sort-key]")
};

const weekdayOrder = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const buyInTierLabels = {
  micro: "Micro up to $11",
  low: "$11 to $55",
  mid: "$55 to $215",
  high: "Over $215"
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0
});

function createOption(value, label = value) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function createChip(value, label = value, selected = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `chip${selected ? " is-selected" : ""}`;
  button.dataset.value = value;
  button.textContent = label;
  return button;
}

function formatStartTime(iso) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(iso));
}

function getWeekday(iso) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long"
  }).format(new Date(iso));
}

function renderChipGroup(container, values, selectedSet, labelMap = {}) {
  container.replaceChildren(
    ...values.map((value) => createChip(value, labelMap[value] || value, selectedSet.has(value)))
  );
}

function getBuyInTier(value) {
  if (value <= 11) {
    return "micro";
  }

  if (value <= 55) {
    return "low";
  }

  if (value <= 215) {
    return "mid";
  }

  return "high";
}

function getFilteredTournaments() {
  const siteValues = state.selected.site;
  const gameValues = state.selected.game;
  const dayValues = state.selected.day;
  const speedValues = state.selected.speed;
  const formatValues = state.selected.format;
  const buyInTierValues = state.selected.buyInTier;
  const searchValue = elements.search.value.trim().toLowerCase();
  const buyInCapValue = Number(elements.buyInCap.value);
  const guaranteeMinValue = Number(elements.guaranteeMin.value);

  const filtered = state.tournaments.filter((event) => {
    if (siteValues.size && !siteValues.has(event.site)) {
      return false;
    }

    if (gameValues.size && !gameValues.has(event.gameType)) {
      return false;
    }

    if (dayValues.size && !dayValues.has(getWeekday(event.startTime))) {
      return false;
    }

    if (speedValues.size && !speedValues.has(event.speed)) {
      return false;
    }

    if (formatValues.size && !formatValues.has(event.format)) {
      return false;
    }

    if (buyInTierValues.size && !buyInTierValues.has(getBuyInTier(event.buyInUsd))) {
      return false;
    }

    if (elements.buyInCap.value && event.buyInUsd > buyInCapValue) {
      return false;
    }

    if (elements.guaranteeMin.value && event.guaranteeUsd < guaranteeMinValue) {
      return false;
    }

    if (elements.overlayOnly.checked && !(event.estimatedOverlay > 0)) {
      return false;
    }

    if (elements.guaranteedOnly.checked && !(event.guaranteeUsd > 0)) {
      return false;
    }

    if (!searchValue) {
      return true;
    }

    const haystack = `${event.site} ${event.name}`.toLowerCase();
    return haystack.includes(searchValue);
  });

  const sortValue = `${state.sort.key}-${state.sort.direction}`;
  const sorters = {
    "start-asc": (a, b) => a.startTimestamp - b.startTimestamp,
    "start-desc": (a, b) => b.startTimestamp - a.startTimestamp,
    "buyin-desc": (a, b) => b.buyInUsd - a.buyInUsd,
    "buyin-asc": (a, b) => a.buyInUsd - b.buyInUsd,
    "guarantee-desc": (a, b) => b.guaranteeUsd - a.guaranteeUsd,
    "guarantee-asc": (a, b) => a.guaranteeUsd - b.guaranteeUsd,
    "value-desc": (a, b) => b.valueScore - a.valueScore,
    "overlay-desc": (a, b) => (b.estimatedOverlay || 0) - (a.estimatedOverlay || 0),
    "name-asc": (a, b) => a.name.localeCompare(b.name),
    "site-asc": (a, b) => a.site.localeCompare(b.site) || a.startTimestamp - b.startTimestamp
  };

  return filtered.toSorted(sorters[sortValue] || sorters["start-asc"]);
}

function renderSortButtons() {
  const arrows = {
    start: document.querySelector("#sort-arrow-start"),
    buyin: document.querySelector("#sort-arrow-buyin"),
    guarantee: document.querySelector("#sort-arrow-guarantee")
  };

  Object.entries(arrows).forEach(([key, arrow]) => {
    if (!arrow) {
      return;
    }

    arrow.textContent =
      state.sort.key === key ? (state.sort.direction === "asc" ? "↑" : "↓") : "↕";
  });
}

function renderFilterChips() {
  renderChipGroup(elements.site, state.filters.sites, state.selected.site);
  renderChipGroup(elements.game, state.filters.gameTypes, state.selected.game);
  renderChipGroup(
    elements.day,
    [...new Set(state.tournaments.map((event) => getWeekday(event.startTime)))].sort(
      (a, b) => weekdayOrder.indexOf(a) - weekdayOrder.indexOf(b)
    ),
    state.selected.day
  );
  renderChipGroup(elements.speed, state.filters.speeds, state.selected.speed);
  renderChipGroup(elements.format, state.filters.formats, state.selected.format);
  renderChipGroup(
    elements.buyInTier,
    ["micro", "low", "mid", "high"],
    state.selected.buyInTier,
    buyInTierLabels
  );
}

function renderSummary(events) {
  const totalGuarantee = events.reduce((sum, event) => sum + event.guaranteeUsd, 0);
  const avgBuyIn = events.length
    ? Math.round(events.reduce((sum, event) => sum + event.buyInUsd, 0) / events.length)
    : 0;
  const bestValue = events.reduce((best, event) => Math.max(best, event.valueScore), 0);
  const overlayCount = events.filter((event) => event.estimatedOverlay > 0).length;
  const liveEvents = events.filter((event) => event.source === "live").length;

  const tiles = [
    { label: "Visible events", value: events.length },
    { label: "Live events", value: liveEvents },
    { label: "Total guarantees", value: currency.format(totalGuarantee) },
    { label: "Average buy-in", value: currency.format(avgBuyIn) },
    { label: "Overlay spots", value: overlayCount || 0 },
    { label: "Best value score", value: bestValue.toFixed(1) }
  ];

  elements.summary.replaceChildren(
    ...tiles.map((tile) => {
      const article = document.createElement("article");
      article.className = "summary-tile";
      article.innerHTML = `<span>${tile.label}</span><strong>${tile.value}</strong>`;
      return article;
    })
  );
}

function renderTable(events) {
  elements.body.replaceChildren();

  if (!events.length) {
    const row = document.createElement("tr");
    row.innerHTML =
      '<td class="empty-state" colspan="11">No tournaments match these filters yet.</td>';
    elements.body.appendChild(row);
    return;
  }

  events.forEach((event) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${formatStartTime(event.startTime)}</td>
      <td><span class="site-pill">${event.site}</span></td>
      <td>${event.name}</td>
      <td>${currency.format(event.buyInUsd)}</td>
      <td>${currency.format(event.guaranteeUsd)}</td>
      <td>${Number.isFinite(event.entries) ? event.entries : "—"}</td>
      <td>${event.gameType}</td>
      <td>${event.speed}</td>
      <td>${event.format}</td>
      <td>${event.source === "live" ? "Live" : "Mock"}</td>
      <td><span class="value-pill">${event.valueScore}</span></td>
    `;
    elements.body.appendChild(row);
  });
}

function render() {
  const events = getFilteredTournaments();
  elements.resultsMeta.textContent = `${events.length} tournaments shown`;
  elements.liveCount.textContent = String(state.tournaments.length);
  elements.liveSourceCount.textContent = String(
    state.tournaments.filter((event) => event.source === "live").length
  );
  elements.sitesCount.textContent = String(new Set(state.tournaments.map((event) => event.site)).size);
  renderFilterChips();
  renderSortButtons();
  renderSummary(events);
  renderTable(events);
}

function resetFilters() {
  elements.search.value = "";
  Object.values(state.selected).forEach((set) => set.clear());
  state.sort = { key: "start", direction: "asc" };
  elements.buyInCap.value = "";
  elements.guaranteeMin.value = "";
  elements.overlayOnly.checked = false;
  elements.guaranteedOnly.checked = false;
  render();
}

function bindChipGroup(container, set) {
  container.addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");

    if (!chip) {
      return;
    }

    const { value } = chip.dataset;

    if (set.has(value)) {
      set.delete(value);
    } else {
      set.add(value);
    }

    render();
  });
}

function bindEvents() {
  [
    elements.search,
    elements.overlayOnly,
    elements.guaranteedOnly,
    elements.buyInCap,
    elements.guaranteeMin
  ].forEach((element) => element.addEventListener("input", render));

  bindChipGroup(elements.site, state.selected.site);
  bindChipGroup(elements.game, state.selected.game);
  bindChipGroup(elements.day, state.selected.day);
  bindChipGroup(elements.speed, state.selected.speed);
  bindChipGroup(elements.format, state.selected.format);
  bindChipGroup(elements.buyInTier, state.selected.buyInTier);

  elements.sortButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.sortKey;

      if (state.sort.key === key) {
        state.sort.direction = state.sort.direction === "asc" ? "desc" : "asc";
      } else {
        state.sort = { key, direction: "asc" };
      }

      render();
    });
  });

  elements.reset.addEventListener("click", resetFilters);
}

async function bootstrap() {
  const [filtersResponse, tournamentsResponse] = await Promise.all([
    fetch("/api/filters"),
    fetch("/api/tournaments")
  ]);

  state.filters = await filtersResponse.json();
  state.tournaments = (await tournamentsResponse.json()).tournaments;

  bindEvents();
  render();
}

bootstrap().catch((error) => {
  elements.resultsMeta.textContent = "Could not load tournaments";
  elements.body.innerHTML = `<tr><td colspan="11" class="empty-state">${error.message}</td></tr>`;
});
