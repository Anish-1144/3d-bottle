'use client';

import { useState } from 'react';
import { PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';

type Props = {
  paymentIntentId: string;
  amountLabel: string;
  onSuccess: (paymentIntentId: string) => void;
  onCancel: () => void;
  loading?: boolean;
  /** Optional return URL after payment (e.g. 3DS). Defaults to /checkout */
  returnUrl?: string;
};

export default function CheckoutPaymentForm({
  paymentIntentId,
  amountLabel,
  onSuccess,
  onCancel,
  loading = false,
  returnUrl,
}: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setError(null);
    setProcessing(true);
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
      const resolvedReturn =
        returnUrl != null && returnUrl !== ''
          ? returnUrl.startsWith('http')
            ? returnUrl
            : `${baseUrl}${returnUrl.startsWith('/') ? returnUrl : `/${returnUrl}`}`
          : `${baseUrl}/checkout`;

      const { error: submitError, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: resolvedReturn,
        },
        redirect: 'if_required',
      });

      if (submitError) {
        setError(submitError.message || 'Payment failed');
        setProcessing(false);
        return;
      }

      // 3DS / bank redirect: this line often never runs (browser navigates); completion uses return_url → /checkout.
      const pi = paymentIntent;
      if (pi?.status === 'succeeded') {
        onSuccess(pi.id);
        setProcessing(false);
        return;
      }
      if (pi?.status) {
        setError(
          `Payment status: ${pi.status}. If money was taken, open Checkout from your cart link or contact support with your receipt.`,
        );
        setProcessing(false);
        return;
      }
      onSuccess(paymentIntentId);
    } catch (err: any) {
      setError(err.message || 'Payment failed');
    }
    setProcessing(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
        Pay {amountLabel}
      </p>
      <PaymentElement />
      {error && (
        <div
          className="p-3 rounded-lg text-sm"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.2)',
            color: '#fca5a5',
          }}
        >
          {error}
        </div>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 px-4 py-2 border rounded-lg font-medium transition-colors"
          style={{
            backgroundColor: 'var(--card-bg)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          Back
        </button>
        <button
          type="submit"
          disabled={!stripe || !elements || processing || loading}
          className="flex-1 bg-[#4DB64F] text-white py-2 rounded-lg hover:bg-[#45a049] disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition-colors"
        >
          {processing || loading ? 'Processing...' : 'Pay now'}
        </button>
      </div>
    </form>
  );
}
