'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import { orderAPI, designAPI, paymentAPI, shippingAPI, pricingAPI } from '@/lib/api';
import { useCartStore } from '@/lib/store';
import { 
  calculateOrderPrice, 
  SHIPPING_OPTIONS,
  MINIMUM_BOTTLES,
  getCapColorOptions,
  isReginaPostalCode,
  type ShippingMethod,
  type CapColor
} from '@/lib/pricing';
import Header from '@/components/Header';
import CheckoutPaymentForm from '@/components/CheckoutPaymentForm';

const REPEAT_PENDING_KEY = 'repeat_pending_payment';

type Step = 'form' | 'review' | 'payment';

const initialFormData = {
  company_name: '',
  full_name: '',
  email: '',
  phone: '',
  address: '',
  address2: '',
  cityName: '',
  stateName: '',
  countryName: '',
  postalCode: '',
  cityId: 0,
  stateId: 0,
  countryId: 0,
};

type RepeatPendingPayment = {
  formData: typeof initialFormData;
  paymentIntentId: string;
  shippingMethod: ShippingMethod;
  selectedCarrier: any;
  design_id: string;
  quantity: number;
  price: number;
  orderId: string;
  order_type?: 'custom_label' | 'company_label';
};

export default function RepeatOrderPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const orderId = params?.orderId as string;

  const [step, setStep] = useState<Step>('form');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [originalOrder, setOriginalOrder] = useState<any>(null);
  const [design, setDesign] = useState<any>(null);

  const [formData, setFormData] = useState(initialFormData);
  const [quantity, setQuantity] = useState(MINIMUM_BOTTLES);
  const [capColor, setCapColor] = useState<CapColor>('white');
  const [shrinkWrap, setShrinkWrap] = useState(false);
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('pickup');

  // Local delivery (Regina, SK) — postal code check
  const [localDeliveryPostalInput, setLocalDeliveryPostalInput] = useState('');
  const [localDeliveryEligible, setLocalDeliveryEligible] = useState<boolean | null>(null);

  // Carrier rates (same as checkout)
  const [carrierRates, setCarrierRates] = useState<any[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState<any | null>(null);
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState('');
  const [boxConfig, setBoxConfig] = useState({ boxLength: 40, boxWidth: 25, boxHeight: 20, weightPerCase: 15, bottlesPerCase: 30 });

  useEffect(() => {
    pricingAPI.getConfig().then((res: any) => {
      if (res?.success && res.config) {
        setBoxConfig({
          boxLength: res.config.boxLength ?? 40,
          boxWidth: res.config.boxWidth ?? 25,
          boxHeight: res.config.boxHeight ?? 20,
          weightPerCase: res.config.weightPerCase ?? 15,
          bottlesPerCase: res.config.bottlesPerCase ?? 30,
        });
      }
    }).catch(() => {});
  }, []);

  // Stripe payment
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);
  const [stripePromise] = useState(() => {
    const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    return key ? loadStripe(key) : null;
  });
  const [showOrderSuccessModal, setShowOrderSuccessModal] = useState(false);
  const pendingFormDataRef = useRef<typeof initialFormData | null>(null);

  // Load original order data
  useEffect(() => {
    const loadOrder = async () => {
      if (!orderId) return;

      try {
        setLoading(true);
        const order = await orderAPI.getOrder(orderId);
        setOriginalOrder(order);

        const addr = order.shipping_address;
        if (addr) {
          setFormData({
            company_name: addr.company_name || '',
            full_name: addr.full_name || '',
            email: addr.email || '',
            phone: addr.phone || '',
            address: addr.address || addr.address1 || '',
            address2: addr.address2 || '',
            cityName: addr.cityName || addr.city || '',
            stateName: addr.stateName || '',
            countryName: addr.countryName || addr.country || '',
            postalCode: addr.postalCode || addr.zip || '',
            cityId: addr.cityId || 0,
            stateId: addr.stateId || 0,
            countryId: addr.countryId || 0,
          });
        }

        setQuantity(order.quantity || MINIMUM_BOTTLES);

        const designId = order.design_id?._id || order.design_id;
        if (designId) {
          try {
            const designData = await designAPI.getDesign(designId);
            setDesign(designData);
          } catch (err) {
            console.warn('Could not load design:', err);
          }
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load order. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    loadOrder();
  }, [orderId]);

  // Handle return from Stripe redirect (e.g. 3DS) — complete order when payment succeeded
  const handlingRedirectRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || handlingRedirectRef.current || !orderId) return;
    const redirectStatus = searchParams.get('redirect_status');
    const paymentIntentFromUrl = searchParams.get('payment_intent');
    if (redirectStatus !== 'succeeded' || !paymentIntentFromUrl) return;

    const raw = sessionStorage.getItem(REPEAT_PENDING_KEY);
    if (!raw) return;
    let pending: RepeatPendingPayment;
    try {
      pending = JSON.parse(raw);
    } catch {
      return;
    }
    if (pending.paymentIntentId !== paymentIntentFromUrl || pending.orderId !== orderId) return;

    handlingRedirectRef.current = true;
    (async () => {
      try {
        await completeOrderAfterPayment(paymentIntentFromUrl, pending);
        sessionStorage.removeItem(REPEAT_PENDING_KEY);
        setShowOrderSuccessModal(true);
        window.history.replaceState({}, '', window.location.pathname);
      } catch (e) {
        setError((e as Error).message || 'Failed to complete order after payment.');
      } finally {
        handlingRedirectRef.current = false;
      }
    })();
  }, [searchParams, orderId]);

  // Fetch carrier rates when address has location IDs and shipping method is shipping
  const fetchCarrierRates = useCallback(async () => {
    if (!formData.cityName || !formData.stateName || !formData.countryName || !formData.postalCode) {
      setCarrierRates([]);
      setSelectedCarrier(null);
      return;
    }
    let cityId = formData.cityId;
    let stateId = formData.stateId;
    let countryId = formData.countryId;
    if (!cityId || !stateId || !countryId) {
      setLoadingRates(true);
      setRatesError('');
      try {
        const locationResult = await shippingAPI.getLocationIds({
          city: formData.cityName,
          state: formData.stateName,
          country: formData.countryName,
          address: formData.address,
          postalCode: formData.postalCode,
        });
        if (locationResult.Success) {
          cityId = locationResult.CityId;
          stateId = locationResult.StateId;
          countryId = locationResult.CountryId;
          setFormData(prev => ({ ...prev, cityId, stateId, countryId }));
        } else {
          setRatesError(locationResult.ErrorMessage || 'Could not validate address.');
          setLoadingRates(false);
          return;
        }
      } catch (err: any) {
        setRatesError(err.message || 'Failed to validate address.');
        setLoadingRates(false);
        return;
      }
    }
    if (shippingMethod !== 'shipping') {
      setCarrierRates([]);
      setSelectedCarrier(null);
      return;
    }
    setLoadingRates(true);
    setRatesError('');
    try {
      const cases = Math.ceil(quantity / boxConfig.bottlesPerCase);
      const totalWeight = Math.ceil(cases * boxConfig.weightPerCase);
      const rateRequest = {
        ShipmentCustomers: [{
          CustomerId: 0,
          Name: formData.full_name || formData.company_name,
          Address: formData.address,
          CityId: cityId,
          StateId: stateId,
          countryId: countryId,
          PostalCode: formData.postalCode,
          Email: formData.email,
          Phone: (formData.phone || '').replace(/\D/g, '').slice(0, 10),
          IsShipFrom: false,
          IsBillTo: false,
        }],
        ShipmentItems: [{
          Quantity: cases,
          Width: boxConfig.boxWidth,
          Length: boxConfig.boxLength,
          Height: boxConfig.boxHeight,
          Weight: totalWeight,
          IsStackable: true,
          IsDangerous: false,
          ShipmentContainsDGItems: [],
        }],
      };
      const response = await shippingAPI.getCarrierRates(rateRequest);
      if (response.Success && response.Response) {
        const filtered = (response.Response || []).filter(
          (r: any) => !(r.ServiceName || '').toLowerCase().includes('library')
        );
        setCarrierRates(filtered);
        setRatesError('');
        setSelectedCarrier((prev: any) => {
          if (!prev) return null;
          const match = filtered.find((r: any) => r.CarrierId === prev.CarrierId);
          return match ?? null;
        });
      } else {
        setCarrierRates([]);
        setSelectedCarrier(null);
        setRatesError(response.ErrorMessage || 'Failed to fetch carrier rates');
      }
    } catch (err: any) {
      setCarrierRates([]);
      setSelectedCarrier(null);
      setRatesError(err.message || 'Failed to fetch carrier rates');
    } finally {
      setLoadingRates(false);
    }
  }, [formData, quantity, shippingMethod, boxConfig]);

  useEffect(() => {
    const hasAddress = formData.cityName && formData.stateName && formData.countryName && formData.postalCode;
    const hasIds = formData.cityId && formData.stateId && formData.countryId;
    if (shippingMethod === 'shipping' && (hasIds || hasAddress)) {
      fetchCarrierRates();
    } else {
      setCarrierRates([]);
      setSelectedCarrier(null);
    }
  }, [shippingMethod, formData.cityId, formData.stateId, formData.countryId, formData.cityName, formData.stateName, formData.countryName, formData.postalCode, fetchCarrierRates]);

  const isCompanyStandardRepeat =
    originalOrder?.order_type === 'company_label' ||
    design?.design_json?.isCompanyStandard === true;

  const pricing = calculateOrderPrice({
    quantity,
    capColor,
    shrinkWrap,
    shippingMethod,
    hasSetupFee: false,
    isCompanyStandardLabel: isCompanyStandardRepeat,
  });

  const localDeliveryPrice = SHIPPING_OPTIONS.LOCAL_DELIVERY.price;
  const totalWithShipping =
    pricing.total +
    (shippingMethod === 'shipping' && selectedCarrier ? selectedCarrier.Price : 0) +
    (shippingMethod === 'local_delivery' ? localDeliveryPrice : 0);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStep('review');
  };

  const handleReviewSubmit = async () => {
    setSubmitting(true);
    setError('');

    const designId = design?._id || originalOrder?.design_id?._id || originalOrder?.design_id;
    if (!designId) {
      setError('Design not found. Cannot repeat order.');
      setSubmitting(false);
      return;
    }
    if (!formData.address || !formData.cityName || !formData.stateName || !formData.countryName || !formData.postalCode) {
      setError('All address fields are required: Address, City, State, Country, and Postal Code.');
      setSubmitting(false);
      return;
    }
    if (shippingMethod === 'local_delivery' && localDeliveryEligible !== true) {
      setError('Local Delivery is only available in Regina, SK. Enter a Regina postal code (S4...) and click Check.');
      return;
    }
    if (shippingMethod === 'shipping' && !selectedCarrier) {
      setError('Please select a carrier for shipping.');
      setSubmitting(false);
      return;
    }

    let finalFormData = { ...formData };
    if (shippingMethod === 'shipping' && (!finalFormData.cityId || !finalFormData.stateId || !finalFormData.countryId)) {
      try {
        const locationResult = await shippingAPI.getLocationIds({
          city: finalFormData.cityName,
          state: finalFormData.stateName,
          country: finalFormData.countryName,
          address: finalFormData.address,
          postalCode: finalFormData.postalCode,
        });
        if (locationResult.Success) {
          finalFormData = {
            ...finalFormData,
            cityId: locationResult.CityId,
            stateId: locationResult.StateId,
            countryId: locationResult.CountryId,
          };
          setFormData(finalFormData);
        } else {
          setError('Could not validate address. Please check your address details.');
          setSubmitting(false);
          return;
        }
      } catch (err: any) {
        setError('Failed to validate address. Please try again.');
        setSubmitting(false);
        return;
      }
    }

    try {
      const totalCents = Math.round(totalWithShipping * 100);
      if (totalCents < 50) {
        setError('Order total must be at least $0.50.');
        setSubmitting(false);
        return;
      }
      const { clientSecret, paymentIntentId: piId } = await paymentAPI.createPaymentIntent({
        amount: totalCents,
        currency: 'cad',
        metadata: { customer_email: finalFormData.email || '' },
      });
      if (!clientSecret || !piId) {
        setError('Could not start payment. Please try again.');
        setSubmitting(false);
        return;
      }
      pendingFormDataRef.current = finalFormData;
      setPaymentClientSecret(clientSecret);
      setPaymentIntentId(piId);
      try {
        sessionStorage.setItem(REPEAT_PENDING_KEY, JSON.stringify({
          formData: finalFormData,
          paymentIntentId: piId,
          shippingMethod,
          selectedCarrier: selectedCarrier || null,
          design_id: String(designId),
          quantity,
          price: pricing.total,
          orderId,
          order_type: originalOrder?.order_type === 'company_label' ? 'company_label' : 'custom_label',
        }));
      } catch (_) {}
      setStep('payment');
    } catch (err: any) {
      setError(err.message || 'Failed to start payment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const completeOrderAfterPayment = async (piId: string, fromRedirect?: RepeatPendingPayment) => {
    const finalFormData = fromRedirect?.formData ?? pendingFormDataRef.current ?? formData;
    const useShippingMethod = fromRedirect?.shippingMethod ?? shippingMethod;
    const useSelectedCarrier = fromRedirect?.selectedCarrier ?? selectedCarrier;
    const designId = fromRedirect?.design_id ?? design?._id ?? originalOrder?.design_id?._id ?? originalOrder?.design_id;
    const qty = fromRedirect?.quantity ?? quantity;
    const itemPrice = fromRedirect?.price ?? pricing.total;

    setLoading(true);
    setError('');
    try {
      let savedShipmentData = null;
      if (useShippingMethod === 'shipping' && useSelectedCarrier) {
        const cases = Math.ceil(qty / boxConfig.bottlesPerCase);
        const totalWeight = Math.ceil(cases * boxConfig.weightPerCase);
        const saveShipmentRequest = {
          ShipmentCustomers: [{
            CustomerId: 0,
            Name: finalFormData.full_name || finalFormData.company_name,
            Address: finalFormData.address,
            CityId: finalFormData.cityId,
            StateId: finalFormData.stateId,
            countryId: finalFormData.countryId,
            PostalCode: finalFormData.postalCode,
            Email: finalFormData.email,
            Phone: (finalFormData.phone || '').replace(/\D/g, '').slice(0, 10),
            IsShipFrom: false,
            IsBillTo: false,
          }],
          ShipmentItems: [{
            Quantity: cases,
            Width: boxConfig.boxWidth,
            Length: boxConfig.boxLength,
            Height: boxConfig.boxHeight,
            Weight: totalWeight,
            IsStackable: true,
            IsDangerous: false,
            ShipmentContainsDGItems: [],
          }],
          SelectedCarrier: useSelectedCarrier,
          PONumber: `ORDER-${Date.now()}`,
          ReferenceNumber: `BOTTLE-LABEL-${Date.now()}`,
          IsImperial: false,
        };
        const saveResult = await shippingAPI.saveShipment(saveShipmentRequest);
        if (saveResult.Success && saveResult.ShipmentResponse) {
          savedShipmentData = saveResult.ShipmentResponse;
        } else {
          setError(saveResult.ErrorMessage || 'Failed to save shipment.');
          setLoading(false);
          return;
        }
      }

      await orderAPI.createOrder({
        design_id: designId,
        quantity: qty,
        total_price: itemPrice,
        shipping_address: finalFormData,
        shipping_method: useShippingMethod,
        selectedCarrier: useShippingMethod === 'shipping' ? useSelectedCarrier : null,
        savedShipment: savedShipmentData,
        payment_intent_id: piId,
        order_type:
          (fromRedirect?.order_type ?? originalOrder?.order_type) === 'company_label'
            ? 'company_label'
            : 'custom_label',
      });

      const orderedDesignId =
        designId != null ? String(designId) : '';
      if (orderedDesignId && !orderedDesignId.startsWith('local-')) {
        await useCartStore
          .getState()
          .removeCartItemsByDesignIdsPersisted([orderedDesignId]);
      }
      try {
        if (useCartStore.getState().items.length === 0) {
          sessionStorage.setItem('checkout_order_success', '1');
        }
      } catch (_) {}

      setPaymentClientSecret(null);
      setPaymentIntentId(null);
      pendingFormDataRef.current = null;
      try {
        sessionStorage.removeItem(REPEAT_PENDING_KEY);
      } catch (_) {}
      setShowOrderSuccessModal(true);
    } catch (err: any) {
      setError(err.message || 'Failed to place order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen transition-colors" style={{ backgroundColor: 'var(--background)' }}>
        <Header />
        <main className="max-w-6xl mx-auto p-4">
          <div className="flex items-center justify-center h-64">
            <p style={{ color: 'var(--text-primary)' }}>Loading order...</p>
          </div>
        </main>
      </div>
    );
  }

  if (error && !originalOrder) {
    return (
      <div className="min-h-screen transition-colors" style={{ backgroundColor: 'var(--background)' }}>
        <Header />
        <main className="max-w-6xl mx-auto p-4">
          <div 
            className="border rounded-lg p-4 mb-4"
            style={{ 
              backgroundColor: 'rgba(239, 68, 68, 0.2)', 
              borderColor: 'rgba(239, 68, 68, 0.5)',
              color: '#fca5a5'
            }}
          >
            {error}
          </div>
          <button
            onClick={() => router.push('/orders')}
            className="px-4 py-2 bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] transition-colors"
          >
            Back to Orders
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen transition-colors" style={{ backgroundColor: 'var(--background)' }}>
      <Header />
      <main className="max-w-6xl mx-auto p-4">
        <div className="mb-6">
          <button
            onClick={() => router.push('/orders')}
            className="text-sm mb-4 transition-colors"
            style={{ color: 'var(--text-muted)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--text-primary)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--text-muted)';
            }}
          >
            ← Back to Orders
          </button>
          <h1 
            className="text-3xl font-bold transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            Repeat Order #{originalOrder?.order_id}
          </h1>
          <p 
            className="text-sm mt-2 transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            Review and edit your order details below
          </p>
        </div>

        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            {(['form', 'review', 'payment'] as Step[]).map((s, index) => (
              <div key={s} className="flex items-center flex-1">
                <div className="flex flex-col items-center flex-1">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold transition-colors ${
                      step === s
                        ? 'bg-[#4DB64F] text-white'
                        : step === 'form' && s === 'form'
                        ? 'bg-[#4DB64F] text-white'
                        : step === 'review' && (s === 'form' || s === 'review')
                        ? 'bg-[#4DB64F] text-white'
                        : step === 'payment' && (s === 'form' || s === 'review' || s === 'payment')
                        ? 'bg-[#4DB64F] text-white'
                        : 'bg-var(--input-bg) text-var(--text-muted)'
                    }`}
                    style={{
                      backgroundColor: 
                        step === s || 
                        (step === 'review' && s === 'form') ||
                        (step === 'payment' && (s === 'form' || s === 'review'))
                          ? '#4DB64F'
                          : 'var(--input-bg)',
                      color: 
                        step === s || 
                        (step === 'review' && s === 'form') ||
                        (step === 'payment' && (s === 'form' || s === 'review'))
                          ? '#ffffff'
                          : 'var(--text-muted)'
                    }}
                  >
                    {index + 1}
                  </div>
                  <p 
                    className="text-xs mt-2 text-center transition-colors capitalize"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {s}
                  </p>
                </div>
                {index < 2 && (
                  <div 
                    className="flex-1 h-1 mx-2 transition-colors"
                    style={{
                      backgroundColor: 
                        step === 'review' && s === 'form' ||
                        step === 'payment'
                          ? '#4DB64F'
                          : 'var(--border-color)'
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div 
            className="border rounded-lg px-4 py-3 mb-4 transition-colors"
            style={{ 
              backgroundColor: 'rgba(239, 68, 68, 0.2)', 
              borderColor: 'rgba(239, 68, 68, 0.5)',
              color: '#fca5a5'
            }}
          >
            {error}
          </div>
        )}

        {step === 'form' && (
          <form onSubmit={handleFormSubmit} className="space-y-6">
            <div 
              className="border rounded-lg shadow-lg p-6 transition-colors"
              style={{ 
                backgroundColor: 'var(--card-bg)', 
                borderColor: 'var(--border-color)' 
              }}
            >
              <h2 
                className="text-xl font-semibold mb-4 transition-colors"
                style={{ color: 'var(--text-primary)' }}
              >
                Shipping Information
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={formData.company_name}
                    onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>Address *</label>
                  <input type="text" required value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>Address 2 (Optional)</label>
                  <input type="text" value={formData.address2} onChange={(e) => setFormData({ ...formData, address2: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>Postal Code *</label>
                  <input type="text" required value={formData.postalCode} onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>City *</label>
                  <input type="text" required value={formData.cityName} onChange={(e) => setFormData({ ...formData, cityName: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>State *</label>
                  <input type="text" required value={formData.stateName} onChange={(e) => setFormData({ ...formData, stateName: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>Country *</label>
                  <input type="text" required value={formData.countryName} onChange={(e) => setFormData({ ...formData, countryName: e.target.value })} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                </div>
              </div>
            </div>

            {/* Order Details */}
            <div 
              className="border rounded-lg shadow-lg p-6 transition-colors"
              style={{ 
                backgroundColor: 'var(--card-bg)', 
                borderColor: 'var(--border-color)' 
              }}
            >
              <h2 
                className="text-xl font-semibold mb-4 transition-colors"
                style={{ color: 'var(--text-primary)' }}
              >
                Order Details
              </h2>

              <div className="space-y-4">
                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Quantity (min {MINIMUM_BOTTLES} - 1 case)
                  </label>
                  <input
                    type="number"
                    min={MINIMUM_BOTTLES}
                    step="30"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(MINIMUM_BOTTLES, parseInt(e.target.value) || MINIMUM_BOTTLES))}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                  <p 
                    className="text-xs mt-1 transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Packaged in cases of 30
                  </p>
                </div>

                <div>
                  <label 
                    className="block text-sm font-medium mb-1 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Cap Color
                  </label>
                  <select
                    value={capColor}
                    onChange={(e) => setCapColor(e.target.value as CapColor)}
                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                    style={{ 
                      backgroundColor: 'var(--input-bg)', 
                      borderColor: 'var(--input-border)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {getCapColorOptions().map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shrinkWrap}
                      onChange={(e) => setShrinkWrap(e.target.checked)}
                      className="w-4 h-4 rounded border focus:ring-2 focus:ring-[#4DB64F] transition-colors"
                      style={{ 
                        backgroundColor: 'var(--input-bg)', 
                        borderColor: 'var(--input-border)',
                      }}
                    />
                    <span 
                      className="text-sm transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Poly Shrink Wrap (+$1.99 per case)
                    </span>
                  </label>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1 transition-colors" style={{ color: 'var(--text-secondary)' }}>Delivery Method *</label>
                  <select required value={shippingMethod} onChange={(e) => { setShippingMethod(e.target.value as ShippingMethod); setSelectedCarrier(null); }} className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }}>
                    <option value="pickup">{SHIPPING_OPTIONS.PICKUP.name}</option>
                    <option value="shipping">Shipping (Carrier Rates)</option>
                    <option value="local_delivery">{SHIPPING_OPTIONS.LOCAL_DELIVERY.name} — $50 (Regina, SK only)</option>
                  </select>
                  {shippingMethod === 'local_delivery' && (
                  <div className="mt-3 p-3 border rounded-lg" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border-color)' }}>
                    <p className="text-sm font-medium mb-2 transition-colors" style={{ color: 'var(--text-secondary)' }}>Local Delivery (only available in Regina, SK — $50)</p>
                    <div className="flex flex-wrap gap-2 items-end">
                      <div className="flex-1 min-w-[140px]">
                        <label className="block text-xs mb-1 transition-colors" style={{ color: 'var(--text-muted)' }}>Enter postal code to check availability</label>
                        <input type="text" value={localDeliveryPostalInput} onChange={(e) => { setLocalDeliveryPostalInput(e.target.value.trim().toUpperCase().slice(0, 7)); setLocalDeliveryEligible(null); }} placeholder="e.g. S4P 0A1" className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#4DB64F]" style={{ backgroundColor: 'var(--input-bg)', borderColor: 'var(--input-border)', color: 'var(--text-primary)' }} />
                      </div>
                      <button type="button" onClick={() => { const pc = localDeliveryPostalInput.trim().replace(/\s/g, ''); setLocalDeliveryEligible(pc ? isReginaPostalCode(pc) : null); }} className="px-4 py-2 rounded-lg text-sm font-medium text-white" style={{ backgroundColor: '#4DB64F' }}>Check</button>
                    </div>
                    {localDeliveryEligible === true && <p className="mt-2 text-sm font-medium" style={{ color: '#22c55e' }}>✓ Available. You can proceed.</p>}
                    {localDeliveryEligible === false && <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>Only available in Regina, SK (postal codes S4...).</p>}
                  </div>
                  )}
                </div>
                {shippingMethod === 'shipping' && (
                  <div className="border rounded-lg p-4 transition-colors" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border-color)' }}>
                    <h3 className="text-lg font-semibold mb-3 transition-colors" style={{ color: 'var(--text-primary)' }}>Select Shipping Method</h3>
                    {loadingRates && <div className="text-center py-4 transition-colors" style={{ color: 'var(--text-secondary)' }}>Loading carrier rates...</div>}
                    {ratesError && <div className="mb-3 p-3 rounded-lg transition-colors" style={{ backgroundColor: 'rgba(239, 68, 68, 0.2)', borderColor: 'rgba(239, 68, 68, 0.5)', color: '#fca5a5' }}>{ratesError}</div>}
                    {!loadingRates && !ratesError && carrierRates.length === 0 && (formData.cityId || formData.cityName) && <div className="text-sm transition-colors" style={{ color: 'var(--text-secondary)' }}>Complete address to see carrier rates.</div>}
                    {!loadingRates && carrierRates.length > 0 && (
                      <div className="space-y-2">
                        {carrierRates.map((rate: any, index: number) => {
                          const transitDays = rate.TransitDays != null ? String(rate.TransitDays) : 'N/A';
                          return (
                            <label key={rate.CarrierId || index} className={`flex items-center p-3 border rounded-lg cursor-pointer transition-colors ${selectedCarrier?.CarrierId === rate.CarrierId ? 'ring-2 ring-[#4DB64F]' : ''}`} style={{ backgroundColor: selectedCarrier?.CarrierId === rate.CarrierId ? 'rgba(77, 182, 79, 0.1)' : 'var(--input-bg)', borderColor: selectedCarrier?.CarrierId === rate.CarrierId ? '#4DB64F' : 'var(--input-border)' }}>
                              <input type="radio" name="carrier" checked={selectedCarrier?.CarrierId === rate.CarrierId} onChange={() => setSelectedCarrier(rate)} className="mr-3" />
                              <div className="flex-1">
                                <div className="font-medium transition-colors" style={{ color: 'var(--text-primary)' }}>{rate.CarrierName} {rate.ServiceName || ''}</div>
                                <div className="text-sm transition-colors" style={{ color: 'var(--text-secondary)' }}>{transitDays} days • {rate.Currency || 'CAD'} ${(rate.Price || 0).toFixed(2)}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Design Preview */}
            {originalOrder?.bottle_snapshot && (
              <div 
                className="border rounded-lg shadow-lg p-6 transition-colors w- full"
                style={{ 
                  backgroundColor: 'var(--card-bg)', 
                  borderColor: 'var(--border-color)' 
                }}
              >
                <h2 
                  className="text-xl font-semibold mb-4 transition-colors "
                  style={{ color: 'var(--text-primary)' }}
                >
                  Design Preview
                </h2>
                <img
                  src={originalOrder.bottle_snapshot}
                  alt="Bottle preview"
                  className="w-48 h-48 object-cover rounded-lg border transition-colors"
                  style={{ borderColor: 'var(--border-color)' }}
                />
              </div>
            )}

            <div className="flex gap-4">
              <button
                type="button"
                onClick={() => router.push('/orders')}
                className="px-6 py-3 border rounded-lg transition-colors font-medium"
                style={{ 
                  backgroundColor: 'var(--card-bg)', 
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 px-6 py-3 bg-[#4DB64F] hover:bg-[#45a049] text-white rounded-lg font-medium transition-colors"
              >
                Continue to Review
              </button>
            </div>
          </form>
        )}

        {step === 'review' && (
          <div className="space-y-6">
            <div 
              className="border rounded-lg shadow-lg p-6 transition-colors"
              style={{ 
                backgroundColor: 'var(--card-bg)', 
                borderColor: 'var(--border-color)' 
              }}
            >
              <h2 
                className="text-xl font-semibold mb-4 transition-colors"
                style={{ color: 'var(--text-primary)' }}
              >
                Order Summary
              </h2>

              <div className="space-y-4">
                <div>
                  <h3 
                    className="text-sm font-medium mb-2 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Shipping Information
                  </h3>
                  <div className="p-3 rounded-lg transition-colors" style={{ backgroundColor: 'var(--input-bg)' }}>
                    <p style={{ color: 'var(--text-primary)' }}>{formData.full_name}</p>
                    {formData.company_name && <p style={{ color: 'var(--text-primary)' }}>{formData.company_name}</p>}
                    <p style={{ color: 'var(--text-primary)' }}>{formData.address}</p>
                    {formData.address2 && <p style={{ color: 'var(--text-primary)' }}>{formData.address2}</p>}
                    <p style={{ color: 'var(--text-primary)' }}>{formData.cityName}, {formData.stateName} {formData.countryName} {formData.postalCode}</p>
                    <p style={{ color: 'var(--text-primary)' }}>{formData.email}</p>
                    <p style={{ color: 'var(--text-primary)' }}>{formData.phone}</p>
                  </div>
                </div>

                <div>
                  <h3 
                    className="text-sm font-medium mb-2 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Order Details
                  </h3>
                  <div 
                    className="p-3 rounded-lg transition-colors"
                    style={{ backgroundColor: 'var(--input-bg)' }}
                  >
                    <p style={{ color: 'var(--text-primary)' }}>Quantity: {quantity} bottles</p>
                    <p style={{ color: 'var(--text-primary)' }}>Cap Color: {capColor.charAt(0).toUpperCase() + capColor.slice(1)}</p>
                    <p style={{ color: 'var(--text-primary)' }}>Shrink Wrap: {shrinkWrap ? 'Yes' : 'No'}</p>
                    <p style={{ color: 'var(--text-primary)' }}>
                      Shipping: {shippingMethod === 'pickup' ? 'Pick-up (Free)' : shippingMethod === 'local_delivery' ? `Local Delivery (Regina, SK) — $${localDeliveryPrice.toFixed(2)}` : selectedCarrier ? `${selectedCarrier.CarrierName} ${selectedCarrier.ServiceName || ''} – ${selectedCarrier.Currency || 'CAD'} ${(selectedCarrier.Price || 0).toFixed(2)}` : 'Shipping (Select carrier)'}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 
                    className="text-sm font-medium mb-2 transition-colors"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Pricing Breakdown
                  </h3>
                  <div 
                    className="p-3 rounded-lg transition-colors space-y-2"
                    style={{ backgroundColor: 'var(--input-bg)' }}
                  >
                    <div className="flex justify-between text-sm">
                      <span style={{ color: 'var(--text-secondary)' }}>Bottles ({quantity} × ${pricing.bottlePrice.toFixed(2)})</span>
                      <span style={{ color: 'var(--text-primary)' }}>${pricing.breakdown.bottles.toFixed(2)}</span>
                    </div>
                    {pricing.breakdown.caps > 0 && (
                      <div className="flex justify-between text-sm">
                        <span style={{ color: 'var(--text-secondary)' }}>Cap Color ({quantity} × ${pricing.capPrice.toFixed(2)})</span>
                        <span style={{ color: 'var(--text-primary)' }}>${pricing.breakdown.caps.toFixed(2)}</span>
                      </div>
                    )}
                    {pricing.breakdown.shrinkWrap > 0 && (
                      <div className="flex justify-between text-sm">
                        <span style={{ color: 'var(--text-secondary)' }}>Shrink Wrap</span>
                        <span style={{ color: 'var(--text-primary)' }}>${pricing.breakdown.shrinkWrap.toFixed(2)}</span>
                      </div>
                    )}
                    {(shippingMethod === 'shipping' && selectedCarrier) && (
                      <div className="flex justify-between text-sm">
                        <span style={{ color: 'var(--text-secondary)' }}>Shipping</span>
                        <span style={{ color: 'var(--text-primary)' }}>${(selectedCarrier.Price || 0).toFixed(2)}</span>
                      </div>
                    )}
                    {shippingMethod === 'local_delivery' && (
                      <div className="flex justify-between text-sm">
                        <span style={{ color: 'var(--text-secondary)' }}>Local Delivery (Regina, SK)</span>
                        <span style={{ color: 'var(--text-primary)' }}>${localDeliveryPrice.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-lg font-semibold pt-2 border-t" style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}>
                      <span>Total</span>
                      <span>${totalWithShipping.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => setStep('form')}
                className="px-6 py-3 border rounded-lg transition-colors font-medium"
                style={{ 
                  backgroundColor: 'var(--card-bg)', 
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)'
                }}
              >
                Back to Edit
              </button>
              <button
                onClick={handleReviewSubmit}
                disabled={submitting}
                className="flex-1 px-6 py-3 bg-[#4DB64F] hover:bg-[#45a049] text-white rounded-lg font-medium transition-colors disabled:opacity-50"
              >
                {submitting ? 'Processing...' : 'Proceed to Payment'}
              </button>
            </div>
          </div>
        )}

        {step === 'payment' && paymentClientSecret && stripePromise && paymentIntentId && (
          <div className="border rounded-lg shadow-lg p-6 transition-colors" style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--border-color)' }}>
            <h2 className="text-xl font-semibold mb-4 transition-colors" style={{ color: 'var(--text-primary)' }}>Payment</h2>
            <Elements stripe={stripePromise} options={{ clientSecret: paymentClientSecret, appearance: { theme: 'stripe' } }}>
              <CheckoutPaymentForm
                paymentIntentId={paymentIntentId}
                amountLabel={`$${totalWithShipping.toFixed(2)} CAD`}
                onSuccess={completeOrderAfterPayment}
                onCancel={() => { setPaymentClientSecret(null); setPaymentIntentId(null); setStep('review'); }}
                loading={loading}
                returnUrl={`/orders/repeat/${orderId}`}
              />
            </Elements>
          </div>
        )}

      </main>

      {showOrderSuccessModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 backdrop-blur-sm" style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }} onClick={() => { setShowOrderSuccessModal(false); router.push('/orders'); }} />
          <div className="relative w-full max-w-md rounded-2xl shadow-2xl p-8 text-center overflow-hidden" style={{ backgroundColor: 'var(--card-bg)', border: '1px solid var(--border-color)' }}>
            <div className="mx-auto w-20 h-20 mb-6 flex items-center justify-center">
              <svg viewBox="0 0 52 52" className="w-full h-full">
                <circle cx="26" cy="26" r="24" fill="none" stroke="#4DB64F" strokeWidth="2" style={{ opacity: 0.25 }} />
                <path fill="none" stroke="#4DB64F" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d="M14 27 l7 7 16-18" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2 transition-colors" style={{ color: 'var(--text-primary)' }}>Order placed successfully!</h3>
            <p className="text-sm mb-6 transition-colors" style={{ color: 'var(--text-muted)' }}>You can view your orders using your email and phone number.</p>
            <button type="button" onClick={() => { setShowOrderSuccessModal(false); router.push('/orders'); }} className="w-full py-3 px-4 rounded-xl font-semibold text-white transition-all hover:opacity-95" style={{ backgroundColor: '#4DB64F' }}>View orders</button>
          </div>
        </div>
      )}
    </div>
  );
}

