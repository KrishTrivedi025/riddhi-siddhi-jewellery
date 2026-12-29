export const PAYMENT_MODES = [
    { value: "cash", label: "Cash" },
    { value: "bank", label: "Bank Transfer" },
    { value: "upi", label: "UPI" },
    { value: "cash_discount", label: "Cash/Discount" },
    { value: "upi_discount", label: "UPI/Discount" },
]

// Preserve readable labels for any historical Cheque / Card rows already in the DB.
const LEGACY_MODE_LABELS: Record<string, string> = {
    cheque: "Cheque",
    card: "Credit/Debit Card",
}

export function paymentModeLabel(mode: string): string {
    return PAYMENT_MODES.find((m) => m.value === mode)?.label ?? LEGACY_MODE_LABELS[mode] ?? mode
}
