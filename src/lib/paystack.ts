/**
 * Open Paystack's checkout for a payment our server started. Resolves true
 * when the donor finished it, false when they closed it.
 */
export async function payWithPaystack(accessCode: string): Promise<boolean> {
  // Loaded only when needed: it touches `window`.
  const { default: PaystackPop } = await import("@paystack/inline-js");
  return new Promise((resolve, reject) => {
    new PaystackPop().resumeTransaction(accessCode, {
      onSuccess: () => resolve(true),
      onCancel: () => resolve(false),
      onError: (e) => reject(new Error(e.message || "Paystack could not open.")),
    });
  });
}
