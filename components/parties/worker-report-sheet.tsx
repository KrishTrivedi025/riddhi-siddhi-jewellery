"use client"

import { useEffect, useState } from "react"
import { addMonths, endOfMonth, format, isSameMonth, subMonths } from "date-fns"
import { Dialog as DialogPrimitive } from "radix-ui"
import { pdf } from "@react-pdf/renderer"
import { toast } from "sonner"
import { BookOpen, ChevronLeft, ChevronRight, Download, Loader2, Receipt } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { downloadOrSharePdf, buildShareFilename, describeSharePdfResult } from "@/lib/pdf-download"
import { SupplierStatementDocument } from "./supplier-statement-pdf"
import { getWorkerDateRangeLedger, getWorkerLedger, type MonthKey, type WorkerLedgerSummary } from "@/lib/actions/workers"
import type { SupplierTransactionWithBalance } from "@/lib/actions/supplier-transactions"
import { cn } from "@/lib/utils"

interface WorkerReportSheetProps {
    party: { id: string; name: string }
    trigger: React.ReactNode
}

// A client Date's LOCAL getters (matches what's on screen) — never its UTC getters. See
// MonthKey in lib/date-utils.ts for why a Date can't be handed to a server action as-is.
function toMonthKey(date: Date): MonthKey {
    return { year: date.getFullYear(), month: date.getMonth() }
}

export function WorkerReportSheet({ party, trigger }: WorkerReportSheetProps) {
    const [open, setOpen] = useState(false)

    return (
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
            <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay
                    className="fixed inset-0 z-50 bg-black/50 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
                />
                <DialogPrimitive.Content
                    data-slot="dialog-content"
                    className="fixed inset-0 z-50 bg-background flex flex-col outline-none data-open:animate-in data-open:slide-in-from-bottom-4 data-open:duration-250 data-closed:animate-out data-closed:slide-out-to-bottom-2 data-closed:duration-150"
                >
                    <DialogPrimitive.Title className="sr-only">Report of {party.name}</DialogPrimitive.Title>
                    <ReportBody party={party} open={open} onClose={() => setOpen(false)} />
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    )
}

function ReportBody({
    party,
    open,
    onClose,
}: {
    party: { id: string; name: string }
    open: boolean
    onClose: () => void
}) {
    // Starts unresolved rather than computed from the browser's own `new Date()` —
    // the client (IST) and server (UTC on Vercel) disagree on "the current month" for
    // part of every day, so the server resolves it (see lib/date-utils.ts) and the
    // client adopts that answer once. Every later navigation offsets from that
    // server-confirmed anchor, which stays safe to manipulate locally.
    const [month, setMonth] = useState<Date | null>(null)
    const [summary, setSummary] = useState<WorkerLedgerSummary | null>(null)
    const [transactions, setTransactions] = useState<SupplierTransactionWithBalance[]>([])
    const [loading, setLoading] = useState(false)
    const [downloading, setDownloading] = useState(false)
    const [ledgerOpen, setLedgerOpen] = useState(false)
    const [ledgerFromStr, setLedgerFromStr] = useState("")
    const [ledgerToStr, setLedgerToStr] = useState("")
    const [selectedFY, setSelectedFY] = useState<string>("none")
    const [ledgerDownloading, setLedgerDownloading] = useState(false)

    // Indian Financial Year options (April 1 – March 31)
    const nowYear = new Date().getFullYear()
    const currentFyStart = new Date().getMonth() >= 3 ? nowYear : nowYear - 1
    const fyOptions = [0, 1, 2, 3].map((offset) => {
        const startYear = currentFyStart - offset
        const endYearShort = String(startYear + 1).slice(-2)
        return {
            value: String(startYear),
            label: `FY ${startYear}-${endYearShort} (1 Apr ${startYear} – 31 Mar ${startYear + 1})`,
            from: `${startYear}-04-01`,
            to: `${startYear + 1}-03-31`,
        }
    })

    const handleFyChange = (value: string) => {
        setSelectedFY(value)
        if (value === "none") {
            setLedgerFromStr("")
            setLedgerToStr("")
            return
        }
        const match = fyOptions.find((f) => f.value === value)
        if (match) {
            setLedgerFromStr(match.from)
            setLedgerToStr(match.to)
        }
    }

    const handleLedgerDownload = async () => {
        setLedgerDownloading(true)
        try {
            const fromParam = ledgerFromStr || undefined
            const toParam = ledgerToStr || undefined
            const result = await getWorkerDateRangeLedger(party.id, fromParam, toParam)
            const doc = (
                <SupplierStatementDocument
                    businessName="Riddhi Siddhi Jewellery"
                    partyName={party.name}
                    transactions={result.transactions}
                    openingBalance={result.openingBalance}
                    netBalance={result.netBalance}
                    fromDate={result.fromDate}
                    toDate={result.toDate}
                    generatedAt={new Date()}
                />
            )
            const blob = await pdf(doc).toBlob()
            const filename = buildShareFilename(party.name, "worker_ledger")
            const shareRes = await downloadOrSharePdf(blob, filename)
            const diag = describeSharePdfResult(shareRes)
            if (diag) {
                if (diag.type === "error") toast.error(diag.message)
                else toast.info(diag.message)
            }
            setLedgerOpen(false)
        } catch (err) {
            console.error("Worker ledger PDF error:", err)
            toast.error("Failed to generate ledger PDF")
        } finally {
            setLedgerDownloading(false)
        }
    }

    const ledgerPeriodLabel =
        selectedFY !== "none"
            ? fyOptions.find((f) => f.value === selectedFY)?.label ?? "Selected financial year"
            : ledgerFromStr && ledgerToStr
            ? `${ledgerFromStr} to ${ledgerToStr}`
            : ledgerFromStr
            ? `From ${ledgerFromStr} to today`
            : ledgerToStr
            ? `Up to ${ledgerToStr}`
            : "All time (from first entry to today)"

    useEffect(() => {
        if (!open) return
        let cancelled = false
        setLoading(true)
        getWorkerLedger(party.id, month ? toMonthKey(month) : undefined)
            .then((result) => {
                if (cancelled) return
                setSummary(result.summary)
                setTransactions(result.transactions)
                setMonth((prev) => prev ?? new Date(`${result.summary.month}-01T00:00:00.000Z`))
            })
            .catch(() => {
                if (!cancelled) toast.error("Failed to load report")
            })
            .finally(() => {
                if (!cancelled) setLoading(false)
            })
        return () => {
            cancelled = true
        }
    }, [open, month, party.id])

    const isGet = (summary?.netBalance ?? 0) > 0
    const isCurrentMonth = month ? isSameMonth(month, new Date()) : true

    const handleDownload = async () => {
        if (!summary || !month) return
        setDownloading(true)
        try {
            const doc = (
                <SupplierStatementDocument
                    businessName="Riddhi Siddhi Jewellery"
                    partyName={party.name}
                    // The synthetic "Opening Balance" row is for the app's own on-screen
                    // list — the PDF already has a dedicated Opening Balance box, so
                    // including the row too would show it twice.
                    transactions={transactions.filter((t) => t.type !== "OPENING")}
                    openingBalance={summary.openingBalance}
                    netBalance={summary.netBalance}
                    fromDate={month}
                    toDate={endOfMonth(month)}
                    generatedAt={new Date()}
                />
            )
            const blob = await pdf(doc).toBlob()
            const filename = buildShareFilename(party.name, "worker_report")
            const result = await downloadOrSharePdf(blob, filename)
            const diag = describeSharePdfResult(result)
            if (diag) {
                if (diag.type === "error") toast.error(diag.message)
                else toast.info(diag.message)
            }
        } catch (err) {
            console.error("Worker report PDF error:", err)
            toast.error("Failed to generate PDF")
        } finally {
            setDownloading(false)
        }
    }

    return (
        <>
            <div
                className="flex items-center gap-3 border-b border-border px-4 py-3 shrink-0"
                style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
            >
                <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 -ml-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    aria-label="Close report"
                >
                    <ChevronLeft size={20} />
                </button>
                <h1 className="text-lg font-bold text-foreground truncate">Report of {party.name}</h1>
            </div>

            <div className="flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-2xl px-4 py-5 space-y-5">
                    <div className="flex items-center justify-between">
                        <button
                            type="button"
                            onClick={() => setMonth((m) => (m ? subMonths(m, 1) : m))}
                            disabled={!month}
                            className="p-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label="Previous month"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <p className="text-sm font-semibold text-foreground">
                            {month ? format(month, "MMMM yyyy") : " "}
                        </p>
                        <button
                            type="button"
                            onClick={() => setMonth((m) => (m ? addMonths(m, 1) : m))}
                            disabled={!month || isCurrentMonth}
                            className="p-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label="Next month"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>

                    {loading || !summary ? (
                        <div className="py-14 text-center text-sm text-muted-foreground">Loading…</div>
                    ) : (
                        <>
                            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
                                <span className="text-sm font-medium text-muted-foreground">Net Balance</span>
                                <span className={cn("text-lg font-bold", isGet ? "text-emerald-500" : "text-rose-500")}>
                                    ₹{Math.round(Math.abs(summary.netBalance)).toLocaleString("en-IN")}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="rounded-lg border border-border p-3">
                                    <p className="text-xs text-muted-foreground">Monthly Salary</p>
                                    <p className="text-sm font-semibold text-foreground mt-0.5">
                                        ₹{Math.round(summary.monthlySalary).toLocaleString("en-IN")}
                                    </p>
                                </div>
                                <div className="rounded-lg border border-border p-3">
                                    <p className="text-xs text-muted-foreground">Absent Days</p>
                                    <p className="text-sm font-semibold text-foreground mt-0.5">
                                        {summary.absentDays} (−₹{Math.round(summary.totalAbsentDeduction).toLocaleString("en-IN")})
                                    </p>
                                    {summary.halfDays > 0 && (
                                        <p className="text-xs text-amber-500 mt-0.5">{summary.halfDays} half day{summary.halfDays > 1 ? "s" : ""}</p>
                                    )}
                                </div>
                            </div>

                            <div className="flex items-center justify-between border-y border-border py-3">
                                <div>
                                    <p className="text-sm font-semibold text-foreground">Total</p>
                                    <p className="text-xs text-muted-foreground">{transactions.length} Entries</p>
                                </div>
                                <div className="flex gap-5">
                                    <div className="text-center">
                                        <p className="text-[10px] font-semibold text-muted-foreground uppercase">You Gave</p>
                                        <p className="text-sm font-bold text-rose-500">
                                            ₹{Math.round(summary.totalGave).toLocaleString("en-IN")}
                                        </p>
                                    </div>
                                    <div className="text-center">
                                        <p className="text-[10px] font-semibold text-muted-foreground uppercase">You Got</p>
                                        <p className="text-sm font-bold text-emerald-500">
                                            ₹{Math.round(summary.totalGot).toLocaleString("en-IN")}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {transactions.length === 0 ? (
                                <div className="py-14 text-center space-y-3">
                                    <Receipt size={28} className="mx-auto text-muted-foreground/50" />
                                    <p className="text-muted-foreground text-sm">No entries this month</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {transactions.map((t) => {
                                        const balPositive = t.runningBalance > 0
                                        const balColor =
                                            t.runningBalance === 0
                                                ? "text-muted-foreground"
                                                : balPositive
                                                ? "text-emerald-500"
                                                : "text-rose-500"
                                        const isAbsent = t.type === "ABSENT"
                                        const isHalfDay = t.type === "HALF_DAY"
                                        const isOpening = t.type === "OPENING"
                                        return (
                                            <div
                                                key={t.id}
                                                className="rounded-xl border border-border bg-card p-4 flex items-start justify-between gap-3"
                                            >
                                                <div className="min-w-0 space-y-1.5">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <p className="text-xs text-muted-foreground">
                                                            {format(t.date, "d MMM yy")}
                                                        </p>
                                                        <span
                                                            className={cn(
                                                                "text-[10px] font-semibold px-1.5 py-0.5 rounded bg-current/10",
                                                                balColor
                                                            )}
                                                        >
                                                            Bal. ₹{Math.round(Math.abs(t.runningBalance)).toLocaleString("en-IN")}
                                                        </span>
                                                        {t.paymentMode && (
                                                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                                                {t.paymentMode === "CASH" ? "Cash" : "Online"}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-sm text-foreground">{t.details || ""}</p>
                                                </div>
                                                <span
                                                    className={cn(
                                                        "text-base font-bold shrink-0",
                                                        isAbsent
                                                            ? "text-muted-foreground"
                                                            : isHalfDay
                                                            ? "text-amber-500"
                                                            : isOpening
                                                            ? "text-emerald-500"
                                                            : t.type === "GAVE"
                                                            ? "text-rose-500"
                                                            : "text-emerald-500"
                                                    )}
                                                >
                                                    {isAbsent || isHalfDay ? "−" : ""}₹{Math.round(t.amount).toLocaleString("en-IN")}
                                                </span>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            <div
                className="border-t border-border p-4 shrink-0"
                style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
            >
                <div className="mx-auto flex w-full max-w-2xl items-center gap-3">
                    <Button
                        onClick={handleDownload}
                        disabled={downloading || loading || !summary}
                        className="flex-1 h-11 bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold gap-2"
                    >
                        {downloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                        {downloading ? "Generating..." : "Download"}
                    </Button>
                    <Button
                        type="button"
                        onClick={() => setLedgerOpen(true)}
                        className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold gap-2"
                    >
                        <BookOpen size={16} />
                        Ledger
                    </Button>
                </div>
            </div>

            <Dialog open={ledgerOpen} onOpenChange={setLedgerOpen}>
                <DialogContent className="sm:max-w-md bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Download Ledger — {party.name}</DialogTitle>
                        <DialogDescription className="text-muted-foreground text-xs">
                            Select a date range or financial year. Leave blank to download the full ledger from day 1.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 pt-2">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="worker-ledger-from" className="text-xs text-muted-foreground">
                                    From Date
                                </Label>
                                <Input
                                    id="worker-ledger-from"
                                    type="date"
                                    value={ledgerFromStr}
                                    onChange={(e) => {
                                        setSelectedFY("none")
                                        setLedgerFromStr(e.target.value)
                                    }}
                                    className="bg-muted/50 border-border text-foreground text-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="worker-ledger-to" className="text-xs text-muted-foreground">
                                    To Date
                                </Label>
                                <Input
                                    id="worker-ledger-to"
                                    type="date"
                                    value={ledgerToStr}
                                    onChange={(e) => {
                                        setSelectedFY("none")
                                        setLedgerToStr(e.target.value)
                                    }}
                                    className="bg-muted/50 border-border text-foreground text-sm"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Financial Year (Apr – Mar)</Label>
                            <Select value={selectedFY} onValueChange={handleFyChange}>
                                <SelectTrigger className="w-full bg-muted/50 border-border text-foreground text-sm">
                                    <SelectValue placeholder="Select Financial Year" />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <SelectItem value="none">None (custom dates / all time)</SelectItem>
                                    {fyOptions.map((fy) => (
                                        <SelectItem key={fy.value} value={fy.value}>
                                            {fy.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <p className="text-xs text-muted-foreground rounded-lg bg-muted/40 border border-border px-3 py-2">
                            Period: <span className="font-medium text-foreground">{ledgerPeriodLabel}</span>
                        </p>

                        <Button
                            type="button"
                            onClick={handleLedgerDownload}
                            disabled={ledgerDownloading}
                            className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold gap-2"
                        >
                            {ledgerDownloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                            {ledgerDownloading ? "Generating Ledger..." : "Download"}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
