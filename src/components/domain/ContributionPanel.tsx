"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Toggle, Select, Label, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  HeartHandIcon,
  RepeatIcon,
  ShieldIcon,
  CheckCircleIcon,
} from "@/components/ui/icons";
import { formatCurrency, currencySymbol, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/store";
import {
  paymentsApi,
  sponsorApi,
  type PaymentOptions,
  type PaymentReceipt,
  type PaymentStart,
} from "@/lib/sponsor-api";
import { publicApi } from "@/lib/public-api";
import { StripeCheckout } from "./StripeCheckout";
import { payWithPaystack } from "@/lib/paystack";
import {
  MockCardForm,
  EMPTY_CARD,
  validateCard,
  simulatedOutcome,
  type CardDetails,
  type CardErrors,
} from "./MockCardForm";
import { apiErrorMessage } from "@/lib/use-api";
import { displayFirstName } from "@/lib/names";
import type { Student, Bill } from "@/lib/types";

const NAIRA_QUICK = [5000, 10000, 20000, 50000];

/** One-tap amounts: naira, or round figures worth about the same or more. */
function quickAmounts(currency: string, rate: number): number[] {
  if (currency === "NGN") return NAIRA_QUICK;
  const unit = 20000 / rate; // about ₦20,000
  const size = 10 ** Math.floor(Math.log10(unit));
  const base = Math.max(1, Math.ceil(unit / size) * size);
  return [base, base * 2, base * 5, base * 10];
}

const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });
const COMMON = ["NGN", "USD", "GBP", "EUR", "CAD", "AUD", "GHS", "KES", "ZAR"];

/**
 * Contribution Panel (PRD §4.8): choose a bill, an amount and how to pay.
 *
 * Paystack takes every gift, cards from abroad included (charged in naira;
 * the giver's bank converts). Stripe, which charges a foreign card in its own
 * currency, is offered only when the server has its keys (options.stripe). The card is entered in the gateway's own form, never sent to us, and
 * our server asks the gateway whether it was really paid.
 * While no gateway keys are set the server runs in test mode and MockCardForm
 * stands in (4242… succeeds, 4000 0000 0000 0002 is declined).
 *
 * Signed-out visitors can give once as a guest (name + email); their receipt
 * is emailed. Monthly gifts need a sponsor account.
 */
export function ContributionPanel({
  student,
  selectedBillId,
  onSelectBill,
  onPaid,
}: {
  student: Student;
  selectedBillId?: string;
  onSelectBill?: (id: string) => void;
  /** Called after a confirmed gift so the page can refresh totals. */
  onPaid?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const role = useSession((s) => s.role);
  const isGuest = !role;
  const firstName = displayFirstName(student.name);
  const [paying, setPaying] = useState(false);
  const [pendingNotice, setPendingNotice] = useState(false);
  const [card, setCard] = useState<CardDetails>(EMPTY_CARD);
  const [cardErrors, setCardErrors] = useState<CardErrors>({});
  const [declined, setDeclined] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const activeBills = student.bills.filter(
    (b) => b.status !== "Fully Funded" && b.status !== "Archived"
  );
  const [billId, setBillId] = useState(selectedBillId ?? activeBills[0]?.id ?? "");
  const [amount, setAmount] = useState<number>(NAIRA_QUICK[1]);
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  // What the donor's card is charged in. Paystack gifts are always naira.
  const [chosenCurrency, setCurrency] = useState("USD");
  const [anonymous, setAnonymous] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [chosenMethod, setMethod] = useState<"card" | "paystack">("paystack");
  // Card-from-abroad (Stripe) only when the server offers it.
  const method: "card" | "paystack" = chosenMethod === "card" && options?.stripe ? "card" : "paystack";
  const rates = options?.rates ?? { NGN: 1 };
  const cur = method === "paystack" || !rates[chosenCurrency] ? "NGN" : chosenCurrency;
  const rate = rates[cur];
  const naira = Math.round(amount * rate * 100) / 100;
  const wholeOnly = !!options?.wholeUnitCurrencies.includes(cur);
  const money = (n: number) => formatCurrency(n, cur);
  const [stripeStart, setStripeStart] = useState<PaymentStart | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const [minGift, setMinGift] = useState(1000);
  const [feePercent, setFeePercent] = useState<number | null>(null);
  const [givenNaira, setGivenNaira] = useState(0);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestErrors, setGuestErrors] = useState<{ name?: string; email?: string }>({});
  const { toast } = useToast();

  // Platform minimum gift + default anonymity. A signed-in sponsor's own
  // "give anonymously by default" preference wins over the platform default.
  useEffect(() => {
    let alive = true;
    paymentsApi
      .options()
      .then((o) => alive && setOptions(o))
      .catch(() => undefined);
    publicApi
      .settings()
      .then((s) => {
        if (!alive) return;
        setMinGift(s.minGift);
        setFeePercent(s.platformFeePercent);
        if (role !== "sponsor") setAnonymous(s.anonymousDefault);
      })
      .catch(() => undefined);
    if (role === "sponsor") {
      sponsorApi
        .me()
        .then((sp) => {
          if (alive) setAnonymous(sp.anonymousByDefault);
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [role]);
  const belowMin = !(naira >= minGift);
  // What reaches the student after the commission, in naira.
  const studentGets = feePercent === null ? null : Math.round(naira * (1 - feePercent / 100) * 100) / 100;
  const about = cur === "NGN" ? "" : "about ";

  /** A new way to pay or currency starts on a sensible amount for it. */
  function payWith(nextMethod: "card" | "paystack", nextCurrency: string) {
    setMethod(nextMethod);
    setCurrency(nextCurrency);
    const c = nextMethod === "paystack" || !rates[nextCurrency] ? "NGN" : nextCurrency;
    setAmount(quickAmounts(c, rates[c])[1]);
  }

  // Keep in sync when parent selects a bill (e.g. clicking a bill card).
  const effectiveBillId = selectedBillId ?? billId;
  const bill = student.bills.find((b) => b.id === effectiveBillId) ?? activeBills[0];

  function choose(id: string) {
    setBillId(id);
    onSelectBill?.(id);
  }

  const signInHref = `/signin?role=sponsor&redirect=${encodeURIComponent(pathname)}`;

  /**
   * Sponsors give from their account; signed-out visitors give as a guest
   * (one-time only). Other signed-in roles (students, staff) cannot give.
   */
  function startCheckout() {
    if (role && role !== "sponsor") {
      toast("Only sponsor accounts can make gifts.", "warning");
      return;
    }
    if (isGuest && recurring) {
      toast("Monthly gifts need a sponsor account. Please sign in to give monthly.", "info");
      router.push(signInHref);
      return;
    }
    if (belowMin) {
      toast(`The minimum gift is ${formatCurrency(minGift)}.`, "warning");
      return;
    }
    if (wholeOnly && !Number.isInteger(amount)) {
      toast(`${cur} amounts must be whole numbers.`, "warning");
      return;
    }
    setDeclined(null);
    setCardErrors({});
    setGuestErrors({});
    setStripeStart(null);
    setConfirmOpen(true);
  }

  function validateGuest() {
    const errors: { name?: string; email?: string } = {};
    if (guestName.trim().length < 2) errors.name = "Please enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) errors.email = "Please enter a valid email address.";
    return errors;
  }

  async function confirm() {
    if (!bill || paying) return;
    const simulated = options?.simulated ?? false;
    const errors = simulated ? validateCard(card) : {};
    setCardErrors(errors);
    const gErrors = isGuest ? validateGuest() : {};
    setGuestErrors(gErrors);
    if (Object.keys(errors).length || Object.keys(gErrors).length) return;
    setPaying(true);
    setDeclined(null);
    try {
      const gift = { billId: bill.id, amount, currency: cur, anonymous, method };
      const started = isGuest
        ? await paymentsApi.guestIntent({ ...gift, name: guestName.trim(), email: guestEmail.trim() })
        : recurring
          ? await paymentsApi.recurring(gift)
          : await paymentsApi.intent(gift);
      if (started.simulated) {
        await settle(started, simulatedOutcome(card));
      } else if (started.gateway === "STRIPE") {
        setStripeStart(started); // shows Stripe's own card form in this window
      } else if (await payWithPaystack(started.clientSecret)) {
        // Paid, but we may fail to hear back: the server still gets told by Paystack.
        await settle(started).catch(() => {
          setConfirmOpen(false);
          setPendingNotice(true);
        });
      }
    } catch (err) {
      toast(apiErrorMessage(err, "The payment could not be started."), "error");
    } finally {
      setPaying(false);
    }
  }

  /** Checkout is done: our server checks with the gateway and records the gift. */
  async function settle(started: PaymentStart, simulate?: "success" | "decline") {
    const result = isGuest
      ? await paymentsApi.guestConfirm(started.paymentId, started.clientSecret, simulate)
      : await paymentsApi.confirm(started.paymentId, simulate);
    if (result.status === "Failed") {
      // Keep the checkout open so the sponsor can try another card.
      setStripeStart(null);
      setDeclined("Your card was declined. You have not been charged. Please try another card.");
      return;
    }
    setConfirmOpen(false);
    setStripeStart(null);
    setCard(EMPTY_CARD);
    if (result.status === "Confirmed") {
      setGivenNaira(result.amount);
      // Guests have no session to fetch a receipt with: theirs is emailed.
      setReceipt(isGuest ? null : await paymentsApi.receipt(started.paymentId).catch(() => null));
      setSuccessOpen(true);
      onPaid?.();
    } else {
      setPendingNotice(true);
    }
  }

  if (!bill) {
    return (
      <div className="rounded-card bg-success-soft p-6 text-center">
        <CheckCircleIcon size={32} className="mx-auto mb-2 text-success" />
        <p className="font-semibold text-success">All bills are fully funded!</p>
        <p className="mt-1 text-caption text-muted">Check back soon or browse other students.</p>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-card bg-white p-6 shadow-card">
        <h3 className="font-display text-h3 text-navy">Sponsor {firstName}</h3>
        <p className="mt-1 text-caption text-muted">
          {student.sponsorCount > 0
            ? `${student.sponsorCount} ${student.sponsorCount === 1 ? "person is" : "people are"} sponsoring ${firstName}`
            : `Be the first to sponsor ${firstName}`}
        </p>

        {/* Bill selector */}
        <div className="mt-4">
          <Label>Choose a bill to fund</Label>
          <div className="space-y-2">
            {activeBills.map((b) => {
              const p = pct(b.raised, b.total);
              return (
                <button
                  key={b.id}
                  onClick={() => choose(b.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-input border-[1.5px] p-3 text-left transition-colors",
                    effectiveBillId === b.id ? "border-gold bg-gold/8" : "border-inputborder hover:border-gold/50"
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-caption font-semibold text-navy">{b.name}</p>
                    <p className="text-label text-muted">{formatCurrency(remainingFor(b))} still needed</p>
                  </div>
                  <span className="ml-2 shrink-0 text-label font-semibold text-muted">{p}%</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Payment method */}
        <div className="mt-4 space-y-3">
          {/* Stripe appears only once its keys are set on the server. */}
          {options?.stripe ? (
          <Select
            label="How would you like to pay?"
            value={method}
            onChange={(e) => payWith(e.target.value as "card" | "paystack", chosenCurrency)}
            options={[
              ...(options?.paystack === false ? [] : [{ value: "paystack", label: "Naira (card, transfer or USSD by Paystack)" }]),
              { value: "card", label: "Card from abroad, any currency (Stripe)" },
            ]}
          />
          ) : (
            <div className="rounded-input bg-warm/50 p-3 text-caption text-navy">
              <p className="font-semibold">Pay by card, bank transfer or USSD</p>
              <p className="mt-0.5 text-label text-muted">
                Cards from abroad are welcome. You pay in naira and your bank converts it from your own currency.
              </p>
            </div>
          )}
          {method === "card" && (
            <Select
              label="Currency of your card"
              value={cur}
              onChange={(e) => payWith("card", e.target.value)}
              options={[
                ...COMMON.filter((c) => rates[c]),
                ...Object.keys(rates).filter((c) => !COMMON.includes(c)).sort(),
              ].map((c) => ({ value: c, label: `${c} (${currencyNames.of(c) ?? c})` }))}
            />
          )}
        </div>

        {/* Amount */}
        <div className="mt-4">
          <Label htmlFor="amount">Amount ({cur})</Label>
          <div className="mb-2 grid grid-cols-4 gap-2">
            {quickAmounts(cur, rate).map((a) => (
              <button
                key={a}
                onClick={() => setAmount(a)}
                className={cn(
                  "rounded-input border-[1.5px] py-2 text-caption font-semibold transition-colors",
                  amount === a ? "border-gold bg-gold/10 text-gold-dark" : "border-inputborder text-navy hover:border-gold/50"
                )}
              >
                {money(a)}
              </button>
            ))}
          </div>
          <div className="flex items-center rounded-input border-[1.5px] border-inputborder bg-white px-4 focus-within:border-gold">
            <span className="text-body text-muted">{currencySymbol(cur)}</span>
            <input
              id="amount"
              type="number"
              min={0}
              step={wholeOnly || cur === "NGN" ? 1 : "any"}
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
              className="w-full bg-transparent px-2 py-2.5 text-body text-navy focus:outline-none"
            />
          </div>
          <p className={cn("mt-1 text-label", belowMin ? "font-semibold text-alert" : "text-muted")}>
            Minimum gift: {formatCurrency(minGift)}
            {cur !== "NGN" && ` (about ${money(Math.ceil((minGift / rate) * 100) / 100)})`}
          </p>
          {studentGets !== null && amount > 0 && (
            <p className="mt-1 text-caption text-navy" aria-live="polite">
              {feePercent}% commission. {firstName} receives{" "}
              <span className="font-semibold">{about}{formatCurrency(studentGets)}</span>
              {recurring && " each month"}.
            </p>
          )}
          {cur === "NGN" && amount > 0 && ["USD", "GBP", "EUR"].some((c) => rates[c]) && (
            <p className="mt-1 text-label text-muted" aria-live="polite">
              Paying from abroad? That is about{" "}
              {["USD", "GBP", "EUR"]
                .filter((c) => rates[c])
                .map((c) => formatCurrency(Math.round((amount / rates[c]) * 100) / 100, c))
                .join(" · ")}{" "}
              at today&apos;s rate. Your bank sets the exact amount.
            </p>
          )}
          {cur !== "NGN" && (
            <div className="mt-2 rounded-input bg-success-soft p-3 text-caption text-navy" aria-live="polite">
              <p>
                {money(amount)} = <span className="font-semibold">about {formatCurrency(naira)}</span>
              </p>
              <p className="mt-0.5 text-label text-muted">
                1 {cur} = {formatCurrency(Math.round(rate * 100) / 100)} today. The gift is recorded in naira at the rate when it
                is paid.{" "}
                {options?.ratesSource === "ExchangeRate-API" && (
                  <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" className="underline">
                    Rates By Exchange Rate API
                  </a>
                )}
              </p>
            </div>
          )}
        </div>

        {/* Recurring toggle with annual impact */}
        <div className="mt-4 rounded-input bg-warm/50 p-3">
          <Toggle
            checked={recurring}
            onChange={setRecurring}
            id="recurring"
            label="Make this a monthly gift"
          />
          {isGuest && recurring && (
            <p className="mt-2 text-caption text-muted">
              Monthly gifts need a free sponsor account.{" "}
              <Link href={signInHref} className="font-semibold text-gold-dark underline">
                Sign in
              </Link>{" "}
              or turn this off to give once as a guest.
            </p>
          )}
          {recurring && (
            <p className="mt-2 flex items-center gap-1.5 text-caption text-accent">
              <RepeatIcon size={14} />
              Estimated annual impact: <span className="font-semibold">{money(amount * 12)}</span>
            </p>
          )}
        </div>

        {/* Anonymous toggle */}
        <div className="mt-3">
          <Toggle checked={anonymous} onChange={setAnonymous} id="anon" label="Give anonymously" />
        </div>

        <Button
          variant="primary"
          fullWidth
          size="lg"
          className="mt-5"
          onClick={startCheckout}
          disabled={belowMin}
        >
          <HeartHandIcon size={18} /> Sponsor This Bill
        </Button>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-label text-muted">
          <ShieldIcon size={12} /> Secure payment · every gift is traceable
        </p>
        {isGuest && (
          <p className="mt-2 text-center text-label text-muted">
            No account needed to give once.{" "}
            <Link href={signInHref} className="font-semibold text-gold-dark underline">
              Sign in
            </Link>{" "}
            to track your gifts.
          </p>
        )}
      </div>

      {/* Confirm modal */}
      <Modal
        open={confirmOpen}
        onClose={() => !paying && setConfirmOpen(false)}
        title="Confirm Your Gift"
        footer={
          stripeStart ? undefined : <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={paying}>Cancel</Button>
            <Button loading={paying} variant="primary" onClick={() => void confirm()} disabled={paying}>
              {paying ? "Processing…" : `Pay ${money(amount)}`}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-card bg-warm/50 p-4">
            <div className="flex justify-between text-caption">
              <span className="text-muted">Student</span>
              <span className="font-semibold text-navy">{student.name}</span>
            </div>
            <div className="mt-2 flex justify-between text-caption">
              <span className="text-muted">Bill</span>
              <span className="font-semibold text-navy">{bill.name}</span>
            </div>
            <div className="mt-2 flex justify-between text-caption">
              <span className="text-muted">Amount</span>
              <span className="text-right font-semibold text-navy">
                {money(amount)}{recurring && " / month"}
                {cur !== "NGN" && <span className="block text-label font-normal text-muted">about {formatCurrency(naira)}</span>}
              </span>
            </div>
            {studentGets !== null && (
              <div className="mt-2 flex justify-between text-caption">
                <span className="text-muted">
                  {firstName} receives
                  <span className="block text-label">after {feePercent}% commission</span>
                </span>
                <span className="text-right font-semibold text-success">
                  {about}{formatCurrency(studentGets)}{recurring && " / month"}
                </span>
              </div>
            )}
            <div className="mt-2 flex justify-between text-caption">
              <span className="text-muted">Visibility</span>
              <span>{anonymous ? <Badge tone="navy">Anonymous</Badge> : <Badge tone="gold">Named</Badge>}</span>
            </div>
          </div>
          {isGuest && !stripeStart && (
            <div className="space-y-3">
              <p className="text-caption text-muted">
                Giving as a guest. Your receipt will be emailed to you.{" "}
                <Link href={signInHref} className="font-semibold text-gold-dark underline">
                  Have an account? Sign in
                </Link>
              </p>
              <Input
                id="guest-name"
                label="Your name"
                required
                autoComplete="name"
                value={guestName}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  setGuestErrors((g) => ({ ...g, name: undefined }));
                }}
                error={guestErrors.name}
                hint={anonymous ? "Kept private: the student will see “Anonymous”." : undefined}
              />
              <Input
                id="guest-email"
                type="email"
                label="Email for your receipt"
                required
                autoComplete="email"
                value={guestEmail}
                onChange={(e) => {
                  setGuestEmail(e.target.value);
                  setGuestErrors((g) => ({ ...g, email: undefined }));
                }}
                error={guestErrors.email}
              />
            </div>
          )}
          {declined && (
            <p role="alert" className="rounded-input bg-alert/10 p-3 text-caption font-semibold text-alert">
              {declined}
            </p>
          )}
          {options?.simulated ? (
            <MockCardForm
              card={card}
              onChange={(c) => {
                setCard(c);
                setDeclined(null);
              }}
              errors={cardErrors}
              provider={method === "card" ? "Stripe" : "Paystack"}
            />
          ) : stripeStart ? (
            <StripeCheckout
              start={stripeStart}
              label={`Pay ${money(amount)}`}
              onPaid={() => settle(stripeStart)}
              onError={(m) => toast(m, "error")}
            />
          ) : (
            <p className="text-caption text-muted">
              Next you will enter your card in {method === "card" ? "Stripe" : "Paystack"}&apos;s own secure form.
            </p>
          )}
        </div>
      </Modal>

      {/* Success modal */}
      <Modal open={successOpen} onClose={() => setSuccessOpen(false)} title="">
        <div className="py-4 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircleIcon size={36} />
          </div>
          <h3 className="font-display text-h2 text-navy">Thank you for your generosity!</h3>
          <p className="mt-2 text-body text-muted">
            Your gift of {formatCurrency(givenNaira)} toward <span className="font-semibold text-navy">{bill.name}</span> has been recorded.
            {isGuest ? (
              <> A receipt is on its way to <span className="font-semibold text-navy">{guestEmail.trim()}</span>.</>
            ) : (
              <> {firstName} may send you a thank-you note soon.</>
            )}
          </p>
          {receipt && (
            <dl className="mx-auto mt-5 max-w-sm space-y-1.5 rounded-card bg-warm/50 p-4 text-left text-caption">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Transaction ID</dt>
                <dd className="truncate font-mono text-accent">{receipt.transactionId}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Amount</dt>
                <dd className="font-semibold text-navy">
                  {formatCurrency(receipt.amount)}
                  {receipt.recurring && " / month"}
                  {receipt.charged && <span className="block text-label font-normal text-muted">Card charged {receipt.charged}</span>}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Given as</dt>
                <dd className="text-navy">{receipt.anonymous ? "Anonymous" : receipt.donorName}</dd>
              </div>
            </dl>
          )}
          {isGuest ? (
            <p className="mt-3 text-label text-muted">
              Want to follow {firstName}&apos;s progress?{" "}
              <Link href="/register?role=sponsor" className="font-semibold text-gold-dark underline">
                Create a free sponsor account
              </Link>
              .
            </p>
          ) : (
            <p className="mt-3 text-label text-muted">You can find this gift in your Giving History.</p>
          )}
          <Button variant="primary" className="mt-6" onClick={() => setSuccessOpen(false)}>
            Done
          </Button>
        </div>
      </Modal>

      {/* Live gateway: payment recorded but awaiting the gateway's webhook */}
      <Modal open={pendingNotice} onClose={() => setPendingNotice(false)} title="Payment processing">
        <p className="text-body text-navy/80">
          Your gift has been started and is awaiting confirmation from the payment provider.{" "}
          {isGuest
            ? "We will email your receipt once it is confirmed."
            : "It will appear in your Giving History once confirmed."}
        </p>
      </Modal>
    </>
  );
}

function remainingFor(b: Bill) {
  return Math.max(0, b.total - b.raised);
}
