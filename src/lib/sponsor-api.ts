import { apiClient } from "./api-client";
import type { PaymentStatus, RecurringSponsorship, Sponsor, Student } from "./types";

/** Row of GET /api/sponsors/me/payments (a gift, split per bill). */
export interface SentPaymentRow {
  id: string;
  billId: string;
  studentId: string;
  studentName: string;
  studentPhoto: string;
  billName: string;
  donorName: string;
  anonymous: boolean;
  amount: number;
  charged?: string;
  date: string;
  transactionId: string;
  status: PaymentStatus;
  recurring: boolean;
}

/** GET /api/sponsors/me/dashboard */
export interface SponsorDashboard {
  sponsor: Sponsor;
  kpis: Pick<Sponsor, "totalGiven" | "studentsSponsored" | "activeRecurring" | "monthlyCommitment">;
  myStudents: Student[];
  recentPayments: SentPaymentRow[];
}

/** GET /api/payments/options: ways to pay and today's online exchange rates. */
export interface PaymentOptions {
  paystack: boolean;
  stripe: boolean;
  /** Test mode: no gateway keys yet, so the card form is a stand-in. */
  simulated: boolean;
  /** Naira per 1 unit of each currency a card can be charged in. */
  rates: Record<string, number>;
  /** Currencies that can't be paid in fractions (e.g. JPY). */
  wholeUnitCurrencies: string[];
  ratesUpdatedAt: string | null;
  ratesSource: string | null;
}

/** Response of POST /api/payments/intent and /api/payments/recurring. */
export interface PaymentStart {
  paymentId: string;
  sponsorshipId?: string;
  gateway: "STRIPE" | "PAYSTACK";
  clientSecret: string;
  /** Stripe only. */
  publicKey?: string;
  simulated: boolean;
  /** Naira. */
  amount: number;
  chargeAmount: number;
  chargeCurrency: string;
}

export interface GiftInput {
  billId: string;
  /** In `currency`. */
  amount: number;
  currency: string;
  anonymous: boolean;
  method: "card" | "paystack";
}

export interface PaymentResult {
  paymentId: string;
  status: PaymentStatus;
  /** Naira. */
  amount: number;
  failureReason?: string;
}

export const paymentsApi = {
  options: () => apiClient.get<PaymentOptions>("/api/payments/options", { skipAuth: true }),
  /** One-time gift: creates a PENDING payment for the bill. */
  intent: (gift: GiftInput) => apiClient.post<PaymentStart>("/api/payments/intent", gift),
  /** Monthly sponsorship + its first PENDING payment. */
  recurring: (gift: GiftInput) => apiClient.post<PaymentStart>("/api/payments/recurring", gift),
  /**
   * Checkout finished in the browser: the server asks the gateway itself.
   * `simulate` is the test card's outcome and only counts in test mode.
   */
  confirm: (paymentId: string, simulate?: "success" | "decline") =>
    apiClient.post<PaymentResult>("/api/payments/confirm", { paymentId, simulate }),
  receipt: (paymentId: string) => apiClient.get<PaymentReceipt>(`/api/payments/${paymentId}/receipt`),
  /** Guest checkout (no account): one-time gift; the receipt is emailed to `email`. */
  guestIntent: (gift: GiftInput & { name: string; email: string }) =>
    apiClient.post<PaymentStart>("/api/payments/guest/intent", gift),
  /** Guest confirm: the intent's clientSecret proves the caller started this payment. */
  guestConfirm: (paymentId: string, clientSecret: string, simulate?: "success" | "decline") =>
    apiClient.post<PaymentResult>("/api/payments/guest/confirm", {
      paymentId,
      clientSecret,
      simulate,
    }),
};

/** GET /api/payments/:id/receipt */
export interface PaymentReceipt {
  id: string;
  transactionId: string;
  date: string;
  status: PaymentStatus;
  amount: number;
  charged?: string;
  recurring: boolean;
  donorName: string;
  anonymous: boolean;
  studentName: string;
  congregation: string;
  items: { billName: string; amount: number }[];
  organizationName: string;
}

export const sponsorApi = {
  me: () => apiClient.get<Sponsor>("/api/sponsors/me"),
  dashboard: () => apiClient.get<SponsorDashboard>("/api/sponsors/me/dashboard"),
  /** Full giving history (backend caps perPage at 100). */
  payments: (page = 1) =>
    apiClient.getPage<SentPaymentRow[]>("/api/sponsors/me/payments", { params: { page, perPage: 100 } }),

  recurring: () => apiClient.get<RecurringSponsorship[]>("/api/sponsors/me/recurring"),
  pauseRecurring: (id: string) => apiClient.patch<RecurringSponsorship>(`/api/sponsors/me/recurring/${id}/pause`),
  resumeRecurring: (id: string) => apiClient.patch<RecurringSponsorship>(`/api/sponsors/me/recurring/${id}/resume`),
  cancelRecurring: (id: string) => apiClient.delete(`/api/sponsors/me/recurring/${id}`),
};
