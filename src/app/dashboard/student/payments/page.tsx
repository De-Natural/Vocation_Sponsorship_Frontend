"use client";

import { PageTitle } from "@/components/dashboard/widgets";
import { PaymentHistoryTable, type PaymentRow } from "@/components/domain/PaymentHistoryTable";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { WalletIcon } from "@/components/ui/icons";
import { studentApi } from "@/lib/student-api";
import { useApi } from "@/lib/use-api";
import { publicApi } from "@/lib/public-api";

export default function StudentPaymentsPage() {
  // Payments + the bill list (for bill names) in one go.
  const { data, error, loading, reload } = useApi(() =>
    Promise.all([studentApi.payments(), studentApi.dashboard()])
  );

  // The current rate; older gifts keep the rate they were made at.
  const { data: settings } = useApi(() => publicApi.settings());
  const fee = settings?.platformFeePercent ?? null;

  const rows: PaymentRow[] = data
    ? data[0].map((p) => ({
        ...p,
        billName: data[1].student.bills.find((b) => b.id === p.billId)?.name ?? "General Support",
      }))
    : [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageTitle
        title="Payment History"
        subtitle="Every contribution received toward your formation, with full traceability."
      />
      {fee !== null && (
        <p className="mb-4 rounded-input bg-warm/60 px-4 py-3 text-caption text-navy">
          A {fee}% commission is taken from each gift. &ldquo;You received&rdquo; is what was added to your bills and
          your balance.
        </p>
      )}
      {loading ? (
        <div className="h-64 animate-pulse rounded-card bg-white/60 shadow-card" />
      ) : error ? (
        <EmptyState
          icon={<WalletIcon size={28} />}
          title="Couldn't load your payments"
          description={error}
          action={<Button variant="secondary" onClick={() => void reload()}>Try again</Button>}
        />
      ) : (
        <PaymentHistoryTable rows={rows} perspective="received" />
      )}
    </div>
  );
}
