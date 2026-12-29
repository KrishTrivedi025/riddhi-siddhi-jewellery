import { getDaysInMonth } from "date-fns"

// The per-day rate is never stored — it's always the monthly salary spread across
// however many days the given month actually has (30 in September, 31 in October, ...),
// recomputed wherever it's needed instead of trusted from a saved column. Kept in a
// plain module (no "use server") since it's a synchronous pure function — a file with
// "use server" requires every export to be async, which a helper like this can't be.
//
// Rounded to the nearest whole rupee (half up) — a jewellery shop's salary figures don't
// show paise, and 14000/30 = 466.666... looks broken on screen. Every downstream sum
// (accrual totals, carry-forward) is built from this already-rounded value, so it stays
// a whole number too without needing to round again at each step.
export function dailyRateForMonth(monthlySalary: number, monthStart: Date): number {
    return Math.round(monthlySalary / getDaysInMonth(monthStart))
}

// Half of a (already-rounded) daily rate, itself rounded to the nearest whole rupee —
// 467 / 2 = 233.5 would otherwise show as a fraction again.
export function halfDayAmount(dailyDeduction: number): number {
    return Math.round(dailyDeduction / 2)
}

export type WorkerDayStatus = "ABSENT" | "HALF_DAY" | "PRESENT"
export type EffectiveDayStatus = WorkerDayStatus | "UNMARKED"

// Dates strictly before this cutoff keep the legacy behavior (unmarked = PRESENT) so
// historical balances already recorded before explicit Mark Present shipped never drift.
// From this date onward (2026-12-30 IST), a day must be explicitly marked PRESENT or
// HALF_DAY; once midnight passes (day < todayIST), unmarked days auto-mark as ABSENT.
export const AUTO_ABSENT_CUTOFF_MS = Date.UTC(2026, 11, 30)

export function effectiveDayStatus(
    dayUtcMidnight: Date,
    explicitStatus: WorkerDayStatus | undefined,
    todayIstUtcMidnight: Date
): EffectiveDayStatus {
    if (explicitStatus === "ABSENT" || explicitStatus === "HALF_DAY" || explicitStatus === "PRESENT") {
        return explicitStatus
    }
    const dayMs = dayUtcMidnight.getTime()
    if (dayMs >= AUTO_ABSENT_CUTOFF_MS) {
        return dayMs < todayIstUtcMidnight.getTime() ? "ABSENT" : "UNMARKED"
    }
    return "PRESENT"
}

export function dayPayForStatus(status: EffectiveDayStatus, dailyDeduction: number): number {
    if (status === "PRESENT") return dailyDeduction
    if (status === "HALF_DAY") return halfDayAmount(dailyDeduction)
    return 0
}
