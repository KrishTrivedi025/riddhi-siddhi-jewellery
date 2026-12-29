"use client"

import { useMemo, useState } from "react"
import { Receipt, FileText } from "lucide-react"
import { AnimatedTabs } from "@/components/shared/animated-tabs"
import { PartyBalanceCards } from "./party-balance-cards"
import { PartyAging } from "./party-aging"
import { PartyLedgerTable } from "./party-ledger-table"
import { PartyStatementExport } from "./party-statement-export"
import type { LedgerEntry, PartyLedgerSummary } from "@/lib/actions/party-ledger"

interface PartyGstLedgerTabsProps {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    party: any
    partyType: string
    gstLedger: LedgerEntry[]
    gstSummary: PartyLedgerSummary
    nogstLedger: LedgerEntry[]
    nogstSummary: PartyLedgerSummary
}

export function PartyGstLedgerTabs({
    party,
    partyType,
    gstLedger,
    gstSummary,
    nogstLedger,
    nogstSummary,
}: PartyGstLedgerTabsProps) {
    const [activeTab, setActiveTab] = useState<"gst" | "nogst">("gst")
    const [fromDate, setFromDate] = useState<Date | undefined>()
    const [toDate, setToDate] = useState<Date | undefined>()

    const ledger = activeTab === "gst" ? gstLedger : nogstLedger
    const summary = activeTab === "gst" ? gstSummary : nogstSummary

    const filteredEntries = useMemo(() => {
        if (!fromDate && !toDate) return ledger

        const start = fromDate
            ? new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 0, 0, 0, 0)
            : undefined
        const end = toDate
            ? new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate(), 23, 59, 59, 999)
            : undefined

        return ledger.filter((entry) => {
            const entryDate = new Date(entry.date)
            if (start && entryDate < start) return false
            if (end && entryDate > end) return false
            return true
        })
    }, [ledger, fromDate, toDate])

    const exportSummary = useMemo<PartyLedgerSummary>(() => {
        if (!fromDate && !toDate) return summary

        const totalSales = filteredEntries
            .filter((e) => e.type === "sale")
            .reduce((s, e) => s + e.debit, 0)
        const totalPurchases = filteredEntries
            .filter((e) => e.type === "purchase")
            .reduce((s, e) => s + e.credit, 0)
        const totalPaymentsIn = filteredEntries
            .filter((e) => e.type === "payment_in")
            .reduce((s, e) => s + e.credit, 0)
        const totalPaymentsOut = filteredEntries
            .filter((e) => e.type === "payment_out")
            .reduce((s, e) => s + e.debit, 0)
        const closingBalance =
            filteredEntries.length > 0
                ? filteredEntries[filteredEntries.length - 1].runningBalance
                : 0

        return {
            ...summary,
            totalSales,
            totalPurchases,
            totalPaymentsIn,
            totalPaymentsOut,
            outstandingBalance: Math.abs(closingBalance),
            balanceType: closingBalance >= 0 ? "debit" : "credit",
        }
    }, [summary, filteredEntries, fromDate, toDate])

    return (
        <div className="space-y-4">
            <AnimatedTabs
                layoutIdPrefix="party-gst"
                activeTab={activeTab}
                onChange={(id) => setActiveTab(id as "gst" | "nogst")}
                tabs={[
                    { id: "gst", label: "With GST", icon: <FileText size={14} /> },
                    { id: "nogst", label: "Without GST", icon: <Receipt size={14} /> },
                ]}
            />

            <PartyBalanceCards summary={summary} partyType={partyType} />

            {(partyType === "CUSTOMER" || partyType === "BOTH") && (
                <PartyAging
                    aging={summary.aging}
                    totalOutstanding={summary.outstandingBalance}
                />
            )}

            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h2 className="text-sm font-semibold text-foreground">
                            {activeTab === "gst" ? "With GST — Transaction Ledger" : "Without GST — Transaction Ledger"}
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Full statement of account with running balance
                        </p>
                    </div>
                    <PartyStatementExport
                        party={party}
                        entries={filteredEntries}
                        summary={exportSummary}
                        fromDate={fromDate}
                        toDate={toDate}
                    />
                </div>

                <PartyLedgerTable
                    entries={ledger}
                    partyName={party.name}
                    onDateRangeChange={(from, to) => {
                        setFromDate(from)
                        setToDate(to)
                    }}
                />
            </div>
        </div>
    )
}
