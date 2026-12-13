import { type AnalyticsDay, analyticsTokens } from "@codebot/contracts/ipc";
import type { AppTextKey } from "@codebot/i18n";
import { SlidingTabs } from "@codebot/ui";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { useText } from "../../text";
import { usageCompact, usageCost } from "./usage-format";

const usageActivityMeasures = ["messages", "tokens", "cost"] as const;
type UsageActivityMeasure = (typeof usageActivityMeasures)[number];
const measureLabels = {
  messages: "usage.activity.messages",
  tokens: "usage.activity.tokens",
  cost: "usage.activity.cost",
} as const satisfies Record<UsageActivityMeasure, AppTextKey>;

/** The grid shows this many week columns; the last column is the week of the end date. */
const USAGE_ACTIVITY_WEEKS = 52;
const DAY_MS = 86_400_000;
const LEVELS = [1, 2, 3, 4] as const;

function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}
function dateOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}
/** Monday is 0, Sunday is 6. */
function weekday(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

/** The first date (a Monday) of the grid that ends in the week of `endDate`. */
export function usageActivityStart(endDate: string): string {
  const end = dayNumber(endDate);
  return dateOf(end - weekday(end) - (USAGE_ACTIVITY_WEEKS - 1) * 7);
}

interface ActivityCell {
  date: string;
  index: number;
  week: number;
  row: number;
  day: AnalyticsDay | undefined;
  active: boolean;
  future: boolean;
}

function measureValue(day: AnalyticsDay | undefined, measure: UsageActivityMeasure): number {
  if (!day) return 0;
  if (measure === "messages") return day.userMessages;
  if (measure === "tokens") return analyticsTokens(day);
  return day.estimatedCostUsd ?? 0;
}
function isActive(day: AnalyticsDay | undefined): boolean {
  return !!day && (day.userMessages > 0 || day.turns > 0 || day.processedTokens > 0);
}
function quantile(sorted: number[], fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))] ?? 0;
}
/** Round to whole device pixels, so the tooltip is sharp at every interface size. */
function snap(value: number): number {
  const ratio = window.devicePixelRatio || 1;
  return Math.round(value * ratio) / ratio;
}

export function UsageActivity(props: { daily: AnalyticsDay[]; startDate: string; endDate: string }) {
  const text = useText();
  const { t, format } = text;
  const [measure, setMeasure] = createSignal<UsageActivityMeasure>("messages");
  const [focused, setFocused] = createSignal<number | null>(null);
  const [hovered, setHovered] = createSignal<number | null>(null);
  const shown = () => hovered() ?? focused();

  const cells = createMemo<ActivityCell[]>(() => {
    const byDate = new Map(props.daily.map((day) => [day.date, day]));
    const start = dayNumber(props.startDate);
    const end = dayNumber(props.endDate);
    const result: ActivityCell[] = [];
    for (let index = 0; index < USAGE_ACTIVITY_WEEKS * 7; index++) {
      const date = dateOf(start + index);
      const day = byDate.get(date);
      result.push({
        date,
        index,
        week: Math.floor(index / 7),
        row: index % 7,
        day,
        active: isActive(day),
        future: start + index > end,
      });
    }
    return result;
  });
  const value = (cell: ActivityCell | undefined) => measureValue(cell?.day, measure());
  const thresholds = createMemo(() => {
    const values = cells()
      .map(value)
      .filter((value) => value > 0)
      .sort((a, b) => a - b);
    return [quantile(values, 0.25), quantile(values, 0.5), quantile(values, 0.75)];
  });
  const level = (value: number) => {
    if (value <= 0) return 0;
    const [first = 0, second = 0, third = 0] = thresholds();
    return value <= first ? 1 : value <= second ? 2 : value <= third ? 3 : 4;
  };
  const amount = (number: number, kind = measure()) =>
    kind === "cost"
      ? usageCost(number, text)
      : kind === "tokens"
        ? t("usage.tokensAmount", { tokens: usageCompact(number, text) })
        : t("usage.activity.messageCount", { count: number, amount: format.number(number) });
  const dateLabel = (date: string, weekdayName = true) =>
    format.date(new Date(`${date}T12:00:00Z`), {
      ...(weekdayName ? { weekday: "short" } : {}),
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });

  const stats = createMemo(() => {
    const past = cells().filter((cell) => !cell.future);
    let total = 0;
    let activeDays = 0;
    let longest = 0;
    let run = 0;
    let busiest: ActivityCell | undefined;
    for (const cell of past) {
      total += value(cell);
      if (cell.active) {
        activeDays++;
        run++;
        longest = Math.max(longest, run);
      } else run = 0;
      if (value(cell) > 0 && (!busiest || value(cell) > value(busiest))) busiest = cell;
    }
    // Today does not break the streak before its first message.
    let current = 0;
    for (let index = past.length - 1; index >= 0; index--) {
      if (past[index]?.active) current++;
      else if (index === past.length - 1) continue;
      else break;
    }
    return { total, activeDays, longest, current, busiest };
  });

  const months = createMemo(() => {
    const labels: { week: number; label: string }[] = [];
    let previous = -1;
    for (let week = 0; week < USAGE_ACTIVITY_WEEKS; week++) {
      const monday = new Date(`${cells()[week * 7]?.date ?? props.startDate}T12:00:00Z`);
      const month = monday.getUTCMonth();
      if (month !== previous) {
        labels.push({ week, label: format.date(monday, { month: "short", timeZone: "UTC" }) });
        previous = month;
      }
    }
    // A label for a partial first month would collide with the next one.
    if (labels.length > 1 && (labels[1]?.week ?? 0) - (labels[0]?.week ?? 0) < 3) labels.shift();
    return labels;
  });
  const weekdayLabels = createMemo(() =>
    [0, 2, 4].map((row) => ({
      row,
      label: format.date(new Date(`${cells()[row]?.date ?? props.startDate}T12:00:00Z`), {
        weekday: "short",
        timeZone: "UTC",
      }),
    })),
  );

  const summary = (cell: ActivityCell) =>
    cell.active && cell.day
      ? [
          t("usage.activity.messageCount", {
            count: cell.day.userMessages,
            amount: format.number(cell.day.userMessages),
          }),
          t("usage.activity.turnCount", { count: cell.day.turns, amount: format.number(cell.day.turns) }),
          amount(analyticsTokens(cell.day), "tokens"),
          usageCost(cell.day.estimatedCostUsd, text),
        ]
      : [t("usage.activity.noActivity")];

  let frame: HTMLDivElement | undefined;
  let scroller: HTMLDivElement | undefined;
  let tooltip: HTMLDivElement | undefined;
  const cellElements: HTMLElement[] = [];

  function place() {
    const index = shown();
    const cell = index === null ? undefined : cellElements[index];
    if (!frame || !tooltip || !cell) return;
    const box = frame.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(0, Math.min(rect.left - box.left + rect.width / 2 - width / 2, box.width - width));
    const above = rect.top - box.top - height - 6;
    const top = above >= 0 ? above : rect.bottom - box.top + 6;
    tooltip.style.left = `${snap(left)}px`;
    tooltip.style.top = `${snap(top)}px`;
    tooltip.dataset.placed = "";
  }
  function show(index: number | null, pointer: boolean) {
    if (tooltip && shown() === null) delete tooltip.dataset.placed;
    if (pointer) setHovered(index);
    else setFocused(index);
    requestAnimationFrame(place);
  }
  const lastDay = () => cells().filter((cell) => !cell.future).length - 1;
  const steps: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  function move(event: KeyboardEvent) {
    const index = focused() ?? lastDay();
    let next: number;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = lastDay();
    else if (event.key in steps) next = index + (steps[event.key] ?? 0);
    else return;
    event.preventDefault();
    if (next < 0 || next > lastDay()) return;
    cellElements[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    show(next, false);
  }

  onSettled(() => {
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  });

  return (
    <section class="usage-activity" aria-label={t("usage.activity.label")}>
      <div class="agent-usage-section-header">
        <h3>{t("usage.activity.title")}</h3>
        <SlidingTabs.Root
          value={measure()}
          onChange={(value: string) => {
            const next = usageActivityMeasures.find((candidate) => candidate === value);
            if (next) setMeasure(next);
          }}
        >
          <SlidingTabs.List aria-label={t("usage.activity.measure")}>
            <For each={usageActivityMeasures}>
              {(item) => <SlidingTabs.Trigger value={item}>{t(measureLabels[item])}</SlidingTabs.Trigger>}
            </For>
          </SlidingTabs.List>
        </SlidingTabs.Root>
      </div>
      <div ref={frame} class="usage-activity-frame">
        <div
          ref={scroller}
          class="usage-activity-scroll"
          onScroll={() => {
            setHovered(null);
            if (focused() !== null) requestAnimationFrame(place);
          }}
        >
          <div
            class="usage-activity-grid"
            role="application"
            tabindex={0}
            aria-label={t("usage.activity.label")}
            aria-describedby="usage-activity-tooltip"
            style={{ "--usage-activity-weeks": String(USAGE_ACTIVITY_WEEKS) }}
            onKeyDown={move}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible")) show(focused() ?? lastDay(), false);
            }}
            onBlur={() => setFocused(null)}
            onPointerOver={(event) => {
              const target = event.target instanceof HTMLElement ? event.target.closest("[data-cell]") : null;
              const index = target instanceof HTMLElement ? Number(target.dataset.cell) : Number.NaN;
              if (!Number.isNaN(index) && !cells()[index]?.future) show(index, true);
            }}
            onPointerLeave={() => {
              setHovered(null);
              requestAnimationFrame(place);
            }}
          >
            <For each={months()}>
              {(month) => (
                <span
                  class="usage-activity-month"
                  aria-hidden="true"
                  style={{ "grid-column": `${month.week + 2} / span 4` }}
                >
                  {month.label}
                </span>
              )}
            </For>
            <For each={weekdayLabels()}>
              {(item) => (
                <span class="usage-activity-weekday" aria-hidden="true" style={{ "grid-row": String(item.row + 2) }}>
                  {item.label}
                </span>
              )}
            </For>
            <For each={cells()}>
              {(cell) => (
                <span
                  ref={(element) => {
                    cellElements[cell.index] = element;
                  }}
                  class="usage-activity-cell"
                  data-cell={cell.index}
                  data-level={level(value(cell))}
                  data-future={cell.future ? "" : undefined}
                  data-today={cell.date === props.endDate ? "" : undefined}
                  data-shown={shown() === cell.index ? "" : undefined}
                  style={{ "grid-column": String(cell.week + 2), "grid-row": String(cell.row + 2) }}
                />
              )}
            </For>
          </div>
        </div>
        <div
          ref={tooltip}
          id="usage-activity-tooltip"
          class="usage-activity-tooltip"
          role="tooltip"
          data-open={shown() !== null ? "" : undefined}
        >
          <Show when={shown() !== null && cells()[shown() ?? 0]}>
            {(cell) => (
              <>
                <strong>{dateLabel(cell().date)}</strong>
                <For each={summary(cell())}>{(line) => <span>{line}</span>}</For>
              </>
            )}
          </Show>
        </div>
      </div>
      <div class="usage-activity-footer">
        <dl class="usage-activity-stats">
          <div>
            <dt>{t("usage.activity.total")}</dt>
            <dd>{amount(stats().total)}</dd>
          </div>
          <div>
            <dt>{t("usage.activity.activeDays")}</dt>
            <dd>{format.number(stats().activeDays)}</dd>
          </div>
          <div>
            <dt>{t("usage.activity.currentStreak")}</dt>
            <dd>{t("usage.activity.days", { count: stats().current, days: format.number(stats().current) })}</dd>
          </div>
          <div>
            <dt>{t("usage.activity.longestStreak")}</dt>
            <dd>{t("usage.activity.days", { count: stats().longest, days: format.number(stats().longest) })}</dd>
          </div>
          <div>
            <dt>{t("usage.activity.busiestDay")}</dt>
            <dd>
              <Show when={stats().busiest} fallback={t("usage.activity.none")}>
                {(busiest) => `${dateLabel(busiest().date, false)} · ${amount(value(busiest()))}`}
              </Show>
            </dd>
          </div>
        </dl>
        <div class="usage-activity-legend" aria-hidden="true">
          <span>{t("usage.activity.less")}</span>
          <span class="usage-activity-cell" data-level={0} />
          <For each={LEVELS}>{(item) => <span class="usage-activity-cell" data-level={item} />}</For>
          <span>{t("usage.activity.more")}</span>
        </div>
      </div>
    </section>
  );
}
