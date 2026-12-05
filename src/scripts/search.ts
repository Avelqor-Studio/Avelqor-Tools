// The search dialog's results (src/components/layout/SearchDialog.astro), loaded by
// src/scripts/header.ts on first use, so pages pay for it only when someone searches. The dialog's
// <template> holds every live tool, grouped by category; this clones it into the results, then
// filters what the field holds (text typed before this chunk arrived too), hides the rows that
// don't match, orders the groups and rows by the matcher's ranking (src/lib/search), marks the
// matched letters and keeps the polite status in step. Keys: ArrowDown from the field to the results and through them,
// ArrowUp back to the field, Enter in the field opens the first result, typing on a result goes
// back to the field.
import { filterEntries, matchRanges, type SearchEntry } from "../lib/search";

interface Messages {
  readonly none: string;
  readonly one: string;
  readonly other: string;
}

interface Row extends SearchEntry {
  readonly item: HTMLElement;
  readonly link: HTMLAnchorElement;
  readonly label: HTMLElement;
  readonly group: HTMLElement;
}

// The count is announced once typing pauses, not on every key.
const STATUS_DELAY = 300;

function rowsOf(group: HTMLElement): Row[] {
  const categoryName = group.querySelector("[data-search-group-name]")?.textContent ?? "";
  return [...group.querySelectorAll<HTMLElement>("[data-search-id]")].flatMap((item): Row[] => {
    const link = item.querySelector("a");
    const label = item.querySelector<HTMLElement>("[data-search-name]");
    if (!link || !label) return [];
    return [
      {
        id: item.dataset["searchId"] ?? "",
        name: label.textContent?.trim() ?? "",
        summary: item.querySelector("[data-search-summary]")?.textContent?.trim() ?? "",
        category: "",
        categoryName,
        path: link.pathname,
        keywords: (item.dataset["keywords"] ?? "").split("\n"),
        item,
        link,
        label,
        group,
      },
    ];
  });
}

function highlight(row: Row, query: string): void {
  const parts: (string | HTMLElement)[] = [];
  let at = 0;
  for (const [start, end] of matchRanges(row.name, query)) {
    const mark = document.createElement("mark");
    mark.textContent = row.name.slice(start, end);
    parts.push(row.name.slice(at, start), mark);
    at = end;
  }
  parts.push(row.name.slice(at));
  row.label.replaceChildren(...parts);
}

/** Wires the dialog's results; header.ts calls it once, on first use. */
export function initSearchResults(dialog: HTMLDialogElement, input: HTMLInputElement): void {
  const results = dialog.querySelector<HTMLElement>("[data-search-results]");
  const status = dialog.querySelector<HTMLElement>("[data-search-status]");
  const form = dialog.querySelector<HTMLFormElement>("[data-search-form]");
  const clear = dialog.querySelector<HTMLButtonElement>("[data-search-clear]");
  const json = dialog.querySelector("[data-search-messages]")?.textContent;
  const template = dialog.querySelector<HTMLTemplateElement>("template[data-search-template]");
  // The rows live in a <template> until first use, so pages don't carry them in their DOM.
  if (template && !results?.hasChildNodes()) results?.append(template.content.cloneNode(true));
  const empty = dialog.querySelector<HTMLElement>("[data-search-results] [data-search-empty]");
  if (!results || !status || !empty || !form || !clear || !json) return;
  const messages = JSON.parse(json) as Messages;
  const groups = [...results.querySelectorAll<HTMLElement>("[data-search-group]")];
  const rows = groups.flatMap(rowsOf);
  let timer = 0;

  // The shown results in document order: groups by their best match, rows by rank within them.
  const links = () => [...results.querySelectorAll<HTMLAnchorElement>("li:not([hidden]) > a")];

  const render = () => {
    const query = input.value;
    const found = filterEntries(rows, query);
    const rank = new Map(found.map((row, index) => [row, index]));
    for (const row of rows) {
      row.item.hidden = !rank.has(row);
      row.link.removeAttribute("data-first");
      highlight(row, query);
    }
    const order = (row: Row) => rank.get(row) ?? rows.length;
    const first = (group: HTMLElement) =>
      Math.min(...rows.filter((row) => row.group === group).map(order));
    for (const group of [...groups].sort((a, b) => first(a) - first(b))) {
      group.hidden = first(group) === rows.length;
      const list = group.querySelector("ul");
      const members = rows.filter((row) => row.group === group).sort((a, b) => order(a) - order(b));
      list?.append(...members.map((row) => row.item));
      results.append(group);
    }
    results.append(empty);
    found[0]?.link.setAttribute("data-first", "");
    empty.hidden = found.length > 0;

    clearTimeout(timer);
    const blank = query.trim() === "";
    const text = blank
      ? ""
      : found.length === 0
        ? messages.none
        : found.length === 1
          ? messages.one
          : messages.other.replace("{count}", String(found.length));
    timer = window.setTimeout(() => {
      status.textContent = text;
    }, STATUS_DELAY);
  };

  input.addEventListener("input", render);
  clear.addEventListener("click", () => {
    input.value = "";
    render();
    input.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    links()[0]?.click();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      links()[0]?.focus();
    }
  });
  results.addEventListener("keydown", (event) => {
    const list = links();
    const index = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (index === -1) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      list[Math.min(index + 1, list.length - 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      (list[index - 1] ?? input).focus();
    } else if (
      event.key === "Backspace" ||
      (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey)
    ) {
      // The key lands in the field, which keeps what was typed.
      input.focus();
    }
  });
  render();
}
