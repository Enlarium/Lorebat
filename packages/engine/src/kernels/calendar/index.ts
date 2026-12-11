// The calendar kernel and its formatting: a pure leaf module, importable by the UI
// (docs/app/architecture.md#module-layout). It imports nothing outside kernels/calendar and
// kernels/time, whose instants, clocks and counter it re-exports.
export * from "./spec.js";
export { floorDiv, ceilDiv, mod, countMatches } from "./nano.js";
export { yearStartAt, monthLengthsAt, monthsBetween, meanYear } from "./structure.js";
export { cycleOf, phaseOn, solarOffset, alignOn, snapEpoch, type Cycle, type Alignment } from "./align.js";
export { compile, checkStatic, yearOfClosed, MAX_YEARS, type CompileResult } from "./compile.js";
export { yearIndex, yearOf, yearStart, yearLength, monthLength, monthStart, dayToDate, dateToDay, weekday, rangeDays, shiftYears, ageOn } from "./convert.js";
export { eraAt, shownYear, yearText, formatDay, formatInstant, timeText, dayAt, type MonthName, type Era, type Numbering, type CalendarNames, type CalendarView, type ShownYear, type DayDisplay } from "./format.js";
export { ticks, instantTicks, TICK_LIMIT, type Granularity, type Tick, type InstantTick } from "./ticks.js";
export { inputDate, inputInstant, eraChoices, type DateInput, type InputResult, type InstantInputResult } from "./input.js";
export * from "../time/index.js";
