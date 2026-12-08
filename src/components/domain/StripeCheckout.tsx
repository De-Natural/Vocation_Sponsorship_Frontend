"use client";

import { useMemo, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Button } from "@/components/ui/Button";
import type { PaymentStart } from "@/lib/sponsor-api";

interface Props {
  start: PaymentStart;
  label: string;
  /** The card was accepted: let our server confirm it with Stripe. */
  onPaid: () => Promise<void>;
  onError: (message: string) => void;
}

/** Stripe's own card form. The card number never reaches our site or server. */
export function StripeCheckout(props: Props) {
  const stripe = useMemo(() => loadStripe(props.start.publicKey ?? ""), [props.start.publicKey]);
  return (
    <Elements stripe={stripe} options={{ clientSecret: props.start.clientSecret }}>
      <CardForm {...props} />
    </Elements>
  );
}

function CardForm({ label, onPaid, onError }: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: "if_required",
      });
      if (result.error) setError(result.error.message ?? "Your card was declined.");
      else await onPaid();
    } catch {
      onError("We could not check the payment yet. If your card was charged, the gift will appear shortly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <PaymentElement />
      {error && (
        <p role="alert" className="rounded-input bg-alert/10 p-3 text-caption font-semibold text-alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" fullWidth loading={busy} disabled={!stripe || busy}>
        {label}
      </Button>
    </form>
  );
}
