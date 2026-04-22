"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminSidebar from "@/components/AdminSidebar";
import AdminHeader from "@/components/AdminHeader";
import { AdminSidebarProvider } from "@/components/AdminSidebarContext";
import { adminAPI } from "@/lib/api";
import { Loader2, Save, Plus, Trash2 } from "lucide-react";

export interface PricingTier {
  min: number;
  max: number;
  price: number;
}

export interface PricingConfig {
  tiers: PricingTier[];
  capPriceWhite: number;
  capPriceBlack: number;
  capPriceBlue: number;
  capPriceOther: number;
  /** One-time fee for first custom-label order (storefront checkout); standard label excluded. */
  setupFee: number;
  /** When true, storefront charges $0 for this fee (admin waiver). */
  isWaived: boolean;
  localDeliveryPrice: number;
  boxLength: number;
  boxWidth: number;
  boxHeight: number;
  weightPerCase: number;
}

const DEFAULT_TIERS: PricingTier[] = [
  { min: 30, max: 270, price: 2.5 },
  { min: 300, max: 570, price: 1.05 },
  { min: 600, max: 870, price: 0.96 },
  { min: 900, max: 1470, price: 0.94 },
  { min: 1500, max: 999999, price: 0.9 },
];

const BOTTLES_PER_CASE = 30;
const FIRST_TIER: PricingTier = { min: 30, max: 270, price: 2.5 };

const normalizeTiers = (tiers?: PricingTier[]): PricingTier[] => {
  const list = Array.isArray(tiers) ? [...tiers] : [];
  const hasFirstTier = list.some(
    (t) => Number(t.min) === 30 && Number(t.max) === 270,
  );
  if (!hasFirstTier) {
    list.unshift(FIRST_TIER);
  }
  return list.sort((a, b) => Number(a.min || 0) - Number(b.min || 0));
};

const getCaseLabel = (minBottles: number, maxBottles: number) => {
  const minCases = Math.max(
    1,
    Math.ceil(Number(minBottles || 0) / BOTTLES_PER_CASE),
  );
  if (maxBottles >= 999999) return `${minCases}+ cases`;
  const maxCases = Math.max(
    minCases,
    Math.floor(Number(maxBottles || 0) / BOTTLES_PER_CASE),
  );
  return `${minCases}-${maxCases} cases`;
};

const CAP_COLOR_OPTIONS: {
  key: keyof Pick<
    PricingConfig,
    "capPriceWhite" | "capPriceBlack" | "capPriceBlue" | "capPriceOther"
  >;
  label: string;
  hex: string;
}[] = [
  { key: "capPriceWhite", label: "White", hex: "#FFFFFF" },
  { key: "capPriceBlack", label: "Black", hex: "#000000" },
  { key: "capPriceBlue", label: "Blue", hex: "#0000FF" },
  { key: "capPriceOther", label: "Other colors", hex: "#9370DB" },
];

/** Plain number fields without browser up/down steppers */
const NO_NUMBER_SPINNERS =
  "[-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

const pricingInputClass = `px-3 py-2.5 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-green-500/20 focus:border-green-500 focus:outline-none ${NO_NUMBER_SPINNERS}`;

const pricingTierInputClass = `w-24 px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-green-500/20 focus:border-green-500 focus:outline-none ${NO_NUMBER_SPINNERS}`;

const sectionCardClass =
  "bg-white/95 backdrop-blur rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.06)] border border-gray-200/80 overflow-hidden transition-shadow hover:shadow-[0_12px_28px_rgba(0,0,0,0.08)]";
const sectionHeaderClass =
  "px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white";
const previewCardClass =
  "rounded-xl border border-gray-200 bg-gradient-to-b from-gray-50 to-white p-4 flex items-center justify-center";

export default function AdminPricingPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [config, setConfig] = useState<PricingConfig>({
    tiers: normalizeTiers(DEFAULT_TIERS),
    capPriceWhite: 0,
    capPriceBlack: 0.05,
    capPriceBlue: 0.08,
    capPriceOther: 0.08,
    setupFee: 75,
    isWaived: false,
    localDeliveryPrice: 50,
    boxLength: 40,
    boxWidth: 25,
    boxHeight: 20,
    weightPerCase: 15,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    }
    const adminToken = localStorage.getItem("adminToken");
    if (!adminToken) {
      router.push("/admin/login");
      return;
    }
    loadConfig();
  }, [router]);

  const loadConfig = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = (await adminAPI.getPricingConfig()) as {
        success?: boolean;
        config?: PricingConfig;
      };
      if (res?.success && res.config) {
        const c = res.config;
        setConfig({
          tiers: normalizeTiers(
            c.tiers && c.tiers.length ? c.tiers : DEFAULT_TIERS,
          ),
          capPriceWhite: c.capPriceWhite ?? 0,
          capPriceBlack: c.capPriceBlack ?? 0.05,
          capPriceBlue: c.capPriceBlue ?? 0.08,
          capPriceOther: c.capPriceOther ?? 0.08,
          setupFee: c.setupFee ?? 75,
          isWaived: c.isWaived ?? false,
          localDeliveryPrice: c.localDeliveryPrice ?? 50,
          boxLength: c.boxLength ?? 40,
          boxWidth: c.boxWidth ?? 25,
          boxHeight: c.boxHeight ?? 20,
          weightPerCase: c.weightPerCase ?? 15,
        });
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      setMessage({
        type: "error",
        text: e?.message || "Failed to load pricing config",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = (await adminAPI.updatePricingConfig(
        config as unknown as Record<string, unknown>,
      )) as { success?: boolean; message?: string };
      if (res?.success) {
        setMessage({
          type: "success",
          text: "Pricing configuration saved successfully.",
        });
      } else {
        setMessage({
          type: "error",
          text: (res as { message?: string })?.message || "Failed to save",
        });
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      setMessage({
        type: "error",
        text: e?.message || "Failed to save pricing config",
      });
    } finally {
      setSaving(false);
    }
  };

  const updateTier = (
    index: number,
    field: "min" | "max" | "price",
    value: number,
  ) => {
    setConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.map((t, i) =>
        i === index ? { ...t, [field]: value } : t,
      ),
    }));
  };

  const addTier = () => {
    const last = config.tiers[config.tiers.length - 1];
    const nextMin = last ? last.max + 1 : 300;
    setConfig((prev) => ({
      ...prev,
      tiers: [...prev.tiers, { min: nextMin, max: nextMin + 300, price: 1.05 }],
    }));
  };

  const removeTier = (index: number) => {
    if (config.tiers.length <= 1) return;
    setConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.filter((_, i) => i !== index),
    }));
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: "#ededed" }}
      >
        <div className="flex items-center gap-2 text-gray-700">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading...
        </div>
      </div>
    );
  }

  return (
    <AdminSidebarProvider>
      <div className="flex h-screen overflow-hidden bg-linear-to-b from-gray-100 to-gray-50">
        <AdminSidebar />
        <div className="flex-1 flex flex-col overflow-hidden">
          <AdminHeader />
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-transparent">
            <div className="max-w-6xl mx-auto">
              {/* Page header */}
              <div className="mb-8">
                <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
                  Bottle Pricing
                </h1>
                <p className="mt-1 text-sm text-gray-500">
                  Set bottle and cap prices by quantity and color. Changes apply
                  when you save.
                </p>
              </div>

              {message && (
                <div
                  role="alert"
                  className={`mb-6 p-4 rounded-xl text-sm font-medium ${
                    message.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  {message.text}
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-8">
                {/* Quantity tiers */}
                <section className={sectionCardClass}>
                  <div className={sectionHeaderClass}>
                    <h2 className="text-base font-semibold text-gray-900">
                      Quantity tiers
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Price per bottle by order size. First matching tier (top
                      to bottom) is used.
                    </p>
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 space-y-4">
                        {config.tiers.map((tier, index) => (
                          <div
                            key={index}
                            className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-gray-50/80 border border-gray-100"
                          >
                            <input
                              type="number"
                              min={0}
                              value={tier.min}
                              onChange={(e) =>
                                updateTier(index, "min", Number(e.target.value))
                              }
                              className={pricingTierInputClass}
                            />
                            <span className="text-gray-400 font-medium">–</span>
                            <input
                              type="number"
                              min={0}
                              value={tier.max >= 999999 ? "" : tier.max}
                              placeholder="∞"
                              onChange={(e) =>
                                updateTier(
                                  index,
                                  "max",
                                  e.target.value === ""
                                    ? 999999
                                    : Number(e.target.value),
                                )
                              }
                              className={pricingTierInputClass}
                            />
                            <span className="text-sm text-gray-500">
                              bottles
                            </span>
                            <span className="text-xs text-gray-400">
                              ({getCaseLabel(tier.min, tier.max)})
                            </span>
                            <span className="text-gray-300">@</span>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={tier.price}
                              onChange={(e) =>
                                updateTier(
                                  index,
                                  "price",
                                  Number(e.target.value),
                                )
                              }
                              className={pricingTierInputClass}
                            />
                            <span className="text-sm text-gray-600 font-medium">
                              $/bottle
                            </span>
                            <button
                              type="button"
                              onClick={() => removeTier(index)}
                              disabled={config.tiers.length <= 1}
                              className="ml-auto p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-40 disabled:pointer-events-none"
                              title="Remove tier"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={addTier}
                          className="flex items-center gap-2 text-sm font-medium text-green-600 hover:text-green-700"
                        >
                          <Plus className="w-4 h-4" />
                          Add tier
                        </button>
                      </div>

                      <div className={previewCardClass}>
                        <svg
                          viewBox="0 0 240 220"
                          className="w-full max-w-[240px] h-auto"
                          role="img"
                          aria-label="Quantity tier preview"
                        >
                          <text
                            x="120"
                            y="20"
                            textAnchor="middle"
                            fontSize="12"
                            fill="#166534"
                            fontWeight="600"
                          >
                            Tier Preview
                          </text>
                          {config.tiers.slice(0, 5).map((tier, idx) => {
                            const y = 42 + idx * 34;
                            const width = 70 + idx * 22;
                            return (
                              <g key={`${tier.min}-${tier.max}-${idx}`}>
                                <rect
                                  x={120 - width / 2}
                                  y={y}
                                  width={width}
                                  height={22}
                                  rx={6}
                                  fill="#dcfce7"
                                  stroke="#16a34a"
                                />
                                <text
                                  x={120}
                                  y={y + 15}
                                  textAnchor="middle"
                                  fontSize="10"
                                  fill="#166534"
                                  fontWeight="600"
                                >
                                  {`${tier.min}-${tier.max >= 999999 ? "∞" : tier.max}`}
                                </text>
                              </g>
                            );
                          })}
                          <text
                            x="120"
                            y="214"
                            textAnchor="middle"
                            fontSize="10"
                            fill="#4b5563"
                          >
                            Ascending bottle ranges
                          </text>
                        </svg>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Cap color prices */}
                <section className={sectionCardClass}>
                  <div className={sectionHeaderClass}>
                    <h2 className="text-base font-semibold text-gray-900">
                      Cap color price per bottle
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Extra charge per bottle by cap color.
                    </p>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {CAP_COLOR_OPTIONS.map(({ key, label, hex }) => (
                          <label
                            key={key}
                            className="flex flex-col gap-2 p-4 rounded-lg border border-gray-100 hover:border-gray-200 hover:bg-gray-50/50 transition-colors"
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className="w-6 h-6 rounded-full border-2 border-gray-200 shrink-0 shadow-sm"
                                style={{ backgroundColor: hex }}
                                title={label}
                              />
                              <span className="font-medium text-gray-800">
                                {label}
                              </span>
                              <span className="text-sm text-gray-500">
                                ${Number(config[key]).toFixed(2)}/bottle
                              </span>
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={config[key]}
                              onChange={(e) =>
                                setConfig((c) => ({
                                  ...c,
                                  [key]: Number(e.target.value),
                                }))
                              }
                              className={pricingInputClass}
                            />
                          </label>
                        ))}
                      </div>
                      <div className={previewCardClass}>
                        <svg
                          viewBox="0 0 260 180"
                          className="w-full max-w-[240px] h-auto"
                          role="img"
                          aria-label="Cap color preview"
                        >
                          <text
                            x="130"
                            y="20"
                            textAnchor="middle"
                            fontSize="12"
                            fill="#166534"
                            fontWeight="600"
                          >
                            Cap Price Preview
                          </text>

                          <circle
                            cx="55"
                            cy="62"
                            r="20"
                            fill="#FFFFFF"
                            stroke="#9ca3af"
                            strokeWidth="2"
                          />
                          <text
                            x="85"
                            y="58"
                            fontSize="12"
                            fill="#111827"
                            fontWeight="600"
                          >
                            White
                          </text>
                          <text x="85" y="74" fontSize="11" fill="#4b5563">
                            ${Number(config.capPriceWhite).toFixed(2)}
                          </text>

                          <circle
                            cx="55"
                            cy="112"
                            r="20"
                            fill="#000000"
                            stroke="#374151"
                            strokeWidth="2"
                          />
                          <text
                            x="85"
                            y="108"
                            fontSize="12"
                            fill="#111827"
                            fontWeight="600"
                          >
                            Black
                          </text>
                          <text x="85" y="124" fontSize="11" fill="#4b5563">
                            ${Number(config.capPriceBlack).toFixed(2)}
                          </text>

                          <circle
                            cx="170"
                            cy="62"
                            r="20"
                            fill="#0000FF"
                            stroke="#1d4ed8"
                            strokeWidth="2"
                          />
                          <text
                            x="200"
                            y="58"
                            fontSize="12"
                            fill="#111827"
                            fontWeight="600"
                          >
                            Blue
                          </text>
                          <text x="200" y="74" fontSize="11" fill="#4b5563">
                            ${Number(config.capPriceBlue).toFixed(2)}
                          </text>

                          <circle
                            cx="170"
                            cy="112"
                            r="20"
                            fill="#9370DB"
                            stroke="#7c3aed"
                            strokeWidth="2"
                          />
                          <text
                            x="200"
                            y="108"
                            fontSize="12"
                            fill="#111827"
                            fontWeight="600"
                          >
                            Other
                          </text>
                          <text x="200" y="124" fontSize="11" fill="#4b5563">
                            ${Number(config.capPriceOther).toFixed(2)}
                          </text>
                        </svg>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Custom label — one-time setup fee */}
                <section className={sectionCardClass}>
                  <div className={sectionHeaderClass}>
                    <h2 className="text-base font-semibold text-gray-900">
                      Custom label — one-time setup fee
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Charged once at checkout on a customer&apos;s first order
                      when the cart includes a custom (non–standard) label.
                      Standard company-label orders never include this fee. Used
                      for coupons that waive the setup fee.
                    </p>
                  </div>
                  <div className="p-5">
                    <label className="flex flex-col gap-2 max-w-xs">
                      <span className="text-sm font-medium text-gray-700">
                        Setup fee ($)
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={config.setupFee}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            setupFee: Number(e.target.value),
                          }))
                        }
                        className={pricingInputClass}
                      />
                    </label>
                    <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 max-w-lg p-4 rounded-xl border border-gray-100 bg-gray-50/80">
                      <div>
                        <span className="text-sm font-medium text-gray-800">
                          Setup Fee Waiver
                        </span>
                        <p className="text-xs text-gray-500 mt-1">
                          On: customers pay $0 setup fee (checkout shows list
                          price struck through). Off: normal fee below applies.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={config.isWaived}
                        onClick={() =>
                          setConfig((c) => ({ ...c, isWaived: !c.isWaived }))
                        }
                        className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 ${
                          config.isWaived ? "bg-[#4DB64F]" : "bg-gray-300"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-7 w-7 transform rounded-full bg-white shadow ring-0 transition ${
                            config.isWaived ? "translate-x-6" : "translate-x-0.5"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>

                {/* Box Dimensions & Weight */}
                <section className={sectionCardClass}>
                  <div className={sectionHeaderClass}>
                    <h2 className="text-base font-semibold text-gray-900">
                      Box dimensions &amp; weight
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Shipping box size (cm) and weight per case (kg) used for
                      carrier rate calculations.
                    </p>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-medium text-gray-700">
                            Length (cm)
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={config.boxLength}
                            onChange={(e) =>
                              setConfig((c) => ({
                                ...c,
                                boxLength: Number(e.target.value),
                              }))
                            }
                            className={pricingInputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-medium text-gray-700">
                            Width (cm)
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={config.boxWidth}
                            onChange={(e) =>
                              setConfig((c) => ({
                                ...c,
                                boxWidth: Number(e.target.value),
                              }))
                            }
                            className={pricingInputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-medium text-gray-700">
                            Height (cm)
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={config.boxHeight}
                            onChange={(e) =>
                              setConfig((c) => ({
                                ...c,
                                boxHeight: Number(e.target.value),
                              }))
                            }
                            className={pricingInputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-2">
                          <span className="text-sm font-medium text-gray-700">
                            Weight per case (kg)
                          </span>
                          <input
                            type="number"
                            step="0.1"
                            min={0.1}
                            value={config.weightPerCase}
                            onChange={(e) =>
                              setConfig((c) => ({
                                ...c,
                                weightPerCase: Number(e.target.value),
                              }))
                            }
                            className={pricingInputClass}
                          />
                        </label>
                      </div>
                      <div className={previewCardClass}>
                        <svg
                          viewBox="0 0 220 170"
                          className="w-full max-w-[220px] h-auto"
                          role="img"
                          aria-label="Shipping box preview"
                        >
                          <polygon
                            points="40,60 120,35 190,60 110,85"
                            fill="#dcfce7"
                            stroke="#16a34a"
                            strokeWidth="2"
                          />
                          <polygon
                            points="40,60 40,120 110,145 110,85"
                            fill="#bbf7d0"
                            stroke="#16a34a"
                            strokeWidth="2"
                          />
                          <polygon
                            points="190,60 190,120 110,145 110,85"
                            fill="#86efac"
                            stroke="#16a34a"
                            strokeWidth="2"
                          />
                          <line
                            x1="110"
                            y1="85"
                            x2="110"
                            y2="145"
                            stroke="#15803d"
                            strokeWidth="2"
                          />
                          <line
                            x1="40"
                            y1="60"
                            x2="110"
                            y2="85"
                            stroke="#15803d"
                            strokeWidth="2"
                          />
                          <line
                            x1="190"
                            y1="60"
                            x2="110"
                            y2="85"
                            stroke="#15803d"
                            strokeWidth="2"
                          />
                          <text
                            x="112"
                            y="28"
                            textAnchor="middle"
                            fontSize="11"
                            fill="#15803d"
                            fontWeight="600"
                          >
                            Box Preview
                          </text>
                          <text
                            x="112"
                            y="162"
                            textAnchor="middle"
                            fontSize="10"
                            fill="#166534"
                          >
                            {`${config.boxLength} x ${config.boxWidth} x ${config.boxHeight} cm`}
                          </text>
                        </svg>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Shipping */}
                <section className={sectionCardClass}>
                  <div className={sectionHeaderClass}>
                    <h2 className="text-base font-semibold text-gray-900">
                      Shipping
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Local delivery (e.g. Regina, SK) flat rate.
                    </p>
                  </div>
                  <div className="p-5">
                    <label className="flex flex-col gap-2 max-w-xs">
                      <span className="text-sm font-medium text-gray-700">
                        Local delivery price ($)
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={config.localDeliveryPrice}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            localDeliveryPrice: Number(e.target.value),
                          }))
                        }
                        className={pricingInputClass}
                      />
                    </label>
                  </div>
                </section>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-6 py-2.5 bg-green-600 text-white rounded-xl font-medium text-sm shadow-sm hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        Save configuration
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </main>
        </div>
      </div>
    </AdminSidebarProvider>
  );
}
