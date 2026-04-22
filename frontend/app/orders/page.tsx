"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { orderAPI, authAPI } from "@/lib/api";
import { useCartStore } from "@/lib/store";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import { ArrowLeft, Layers, ShoppingCart, Package } from "lucide-react";

type AuthStep = "email" | "otp" | "authenticated";

const MOBILE_NAV_ITEMS = [
  { id: "design", label: "Design", icon: Layers, path: "/design" },
  { id: "cart", label: "Cart", icon: ShoppingCart, path: "/cart" },
  { id: "my-orders", label: "My Order", icon: Package, path: "/orders" },
] as const;

export default function OrdersPage() {
  const router = useRouter();
  const { items: cartItems } = useCartStore();
  const [authStep, setAuthStep] = useState<AuthStep>("email");
  const [isMobileLayout, setIsMobileLayout] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [error, setError] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpExpiresIn, setOtpExpiresIn] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const handler = () => setIsMobileLayout(mq.matches);
    handler();
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("orderToken");
    if (token) {
      setAuthStep("authenticated");
      loadOrders();
    }
  }, []);

  // OTP countdown timer
  useEffect(() => {
    if (otpExpiresIn > 0) {
      const timer = setTimeout(() => {
        setOtpExpiresIn(otpExpiresIn - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [otpExpiresIn]);

  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError("Please enter your email address");
      return;
    }

    setOtpLoading(true);
    setError("");

    try {
      const response = await authAPI.sendOTP(email);
      setOtpSent(true);
      setOtpExpiresIn(response.expiresIn || 600);
      setAuthStep("otp");
    } catch (err: any) {
      setError(err.message || "Failed to send OTP. Please try again.");
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp || otp.length !== 6) {
      setError("Please enter a valid 6-digit OTP");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await authAPI.verifyOTP(email, otp);
      // Store token in localStorage
      localStorage.setItem("orderToken", response.token);
      setAuthStep("authenticated");
      await loadOrders();
    } catch (err: any) {
      setError(err.message || "Invalid OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const loadOrders = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await orderAPI.getOrdersByContact();
      setOrders(data);
      if (data.length === 0) {
        setError("No orders found for your email address");
      }
    } catch (err: any) {
      // If token is invalid, clear it and reset to email step
      if (
        err.message?.includes("expired") ||
        err.message?.includes("Invalid token")
      ) {
        localStorage.removeItem("orderToken");
        setAuthStep("email");
        setError("Your session has expired. Please authenticate again.");
      } else {
        setError(err.message || "Error loading orders. Please try again.");
      }
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("orderToken");
    setAuthStep("email");
    setEmail("");
    setName("");
    setPhone("");
    setOtp("");
    setOrders([]);
    setOtpSent(false);
  };

  const getStatusColor = (status: string) => {
    // Theme-aware status colors using inline styles
    const colors: Record<string, { bg: string; text: string }> = {
      pending_production: { bg: "rgba(234, 179, 8, 0.2)", text: "#fbbf24" },
      printing: { bg: "rgba(59, 130, 246, 0.2)", text: "#60a5fa" },
      packed: { bg: "rgba(168, 85, 247, 0.2)", text: "#a78bfa" },
      shipped: { bg: "rgba(34, 197, 94, 0.2)", text: "#4ade80" },
      cancelled: { bg: "rgba(239, 68, 68, 0.2)", text: "#f87171" },
    };
    return (
      colors[status] || { bg: "var(--card-bg)", text: "var(--text-primary)" }
    );
  };

  const [activeTab, setActiveTab] = useState<string | null>(null);

  const ordersContent = (
    <>
      {(authStep === "email" || authStep === "otp") && (
        <div
          className="fixed inset-0 z-40 backdrop-blur-sm"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.3)" }}
        />
      )}
      <div className="max-w-7xl mx-auto w-full p-4 sm:p-6 relative z-50">
        <div className="mb-4 sm:mb-6 flex flex-row flex-wrap items-start sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1
              className="text-xl sm:text-2xl md:text-3xl font-bold mb-1 sm:mb-2 transition-colors"
              style={{ color: "var(--text-primary)" }}
            >
              My Orders
            </h1>
            <p
              className="text-xs sm:text-sm transition-colors"
              style={{ color: "var(--text-muted)" }}
            >
              {authStep === "authenticated"
                ? "View and manage your orders"
                : "Enter your email to receive an OTP and access your orders"}
            </p>
          </div>
          {authStep === "authenticated" && (
            <button
              onClick={handleLogout}
              className="shrink-0 px-3 py-2 text-sm border rounded-lg transition-all duration-200 font-medium"
              style={{
                backgroundColor: "var(--card-bg)",
                borderColor: "var(--border-color)",
                color: "var(--text-primary)",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--hover-bg)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "var(--card-bg)";
              }}
            >
              Logout
            </button>
          )}
        </div>

        {/* Authentication Flow - Centered Card */}
        {(authStep === "email" || authStep === "otp") && (
          <div className="fixed inset-0 flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto">
            <div
              className="absolute inset-0 backdrop-blur-md"
              style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
            />

            <div
              className="relative w-full max-w-md border rounded-xl shadow-2xl p-4 sm:p-6 transition-colors my-4"
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.95)",
                borderColor: "rgba(0, 0, 0, 0.1)",
                backdropFilter: "blur(20px)",
              }}
            >
              {/* Back Button */}
              <button
                onClick={() => {
                  setActiveTab(null);
                  router.push("/design");
                }}
                className="flex items-center gap-2 mb-4 text-sm font-medium transition-colors hover:opacity-80"
                style={{ color: "#6b7280" }}
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              {authStep === "email" && (
                <>
                  <h2
                    className="text-xl font-semibold mb-4"
                    style={{ color: "#1f2937" }}
                  >
                    Enter Your Email
                  </h2>
                  <form onSubmit={handleSendOTP} className="space-y-4">
                    <div>
                      <label
                        className="block text-sm font-medium mb-2"
                        style={{ color: "#6b7280" }}
                      >
                        Full Name
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                        style={{
                          backgroundColor: "#ffffff",
                          borderColor: "#d1d5db",
                          color: "#1f2937",
                        }}
                        placeholder="Enter your full name"
                        required
                      />
                    </div>
                    <div>
                      <label
                        className="block text-sm font-medium mb-2"
                        style={{ color: "#6b7280" }}
                      >
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) =>
                          setPhone(e.target.value.replace(/\D/g, ""))
                        }
                        className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                        style={{
                          backgroundColor: "#ffffff",
                          borderColor: "#d1d5db",
                          color: "#1f2937",
                        }}
                        placeholder="Enter your phone number"
                        required
                      />
                    </div>
                    <div>
                      <label
                        className="block text-sm font-medium mb-2"
                        style={{ color: "#6b7280" }}
                      >
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
                        style={{
                          backgroundColor: "#ffffff",
                          borderColor: "#d1d5db",
                          color: "#1f2937",
                        }}
                        placeholder="Enter your email address"
                        required
                      />
                    </div>
                    {error && (
                      <div
                        className="border rounded-lg px-4 py-3 transition-colors"
                        style={{
                          backgroundColor: "rgba(239, 68, 68, 0.2)",
                          borderColor: "rgba(239, 68, 68, 0.5)",
                          color: "#fca5a5",
                        }}
                      >
                        {error}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={otpLoading}
                      className="w-full px-6 py-3 bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition-all duration-200 shadow-md hover:shadow-lg active:scale-[0.98]"
                    >
                      {otpLoading ? (
                        <span className="flex items-center justify-center gap-2">
                          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          Sending OTP...
                        </span>
                      ) : (
                        "Send OTP"
                      )}
                    </button>
                  </form>
                </>
              )}

              {authStep === "otp" && (
                <>
                  <h2
                    className="text-xl font-semibold mb-2"
                    style={{ color: "#1f2937" }}
                  >
                    Enter OTP
                  </h2>
                  <p className="text-sm mb-4" style={{ color: "#6b7280" }}>
                    We've sent a 6-digit OTP to{" "}
                    <strong style={{ color: "#1f2937" }}>{email}</strong>
                  </p>
                  {otpExpiresIn > 0 && (
                    <p className="text-xs mb-4" style={{ color: "#6b7280" }}>
                      OTP expires in {Math.floor(otpExpiresIn / 60)}:
                      {(otpExpiresIn % 60).toString().padStart(2, "0")}
                    </p>
                  )}
                  <form onSubmit={handleVerifyOTP} className="space-y-4">
                    <div>
                      <label
                        className="block text-sm font-medium mb-2"
                        style={{ color: "#6b7280" }}
                      >
                        OTP Code
                      </label>
                      <input
                        type="text"
                        value={otp}
                        onChange={(e) =>
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        className="w-full px-4 py-3 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors text-center text-2xl font-mono tracking-widest"
                        style={{
                          backgroundColor: "#ffffff",
                          borderColor: "#d1d5db",
                          color: "#1f2937",
                        }}
                        placeholder="000000"
                        maxLength={6}
                        required
                      />
                    </div>
                    {error && (
                      <div
                        className="border rounded-lg px-4 py-3 transition-colors"
                        style={{
                          backgroundColor: "rgba(239, 68, 68, 0.2)",
                          borderColor: "rgba(239, 68, 68, 0.5)",
                          color: "#fca5a5",
                        }}
                      >
                        {error}
                      </div>
                    )}
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthStep("email");
                          setOtp("");
                          setError("");
                        }}
                        className="flex-1 px-4 py-3 border rounded-lg transition-all duration-200 font-medium"
                        style={{
                          backgroundColor: "#ffffff",
                          borderColor: "#d1d5db",
                          color: "#1f2937",
                        }}
                      >
                        Change Email
                      </button>
                      <button
                        type="submit"
                        disabled={loading || otp.length !== 6}
                        className="flex-1 px-6 py-3 bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition-all duration-200 shadow-md hover:shadow-lg active:scale-[0.98]"
                      >
                        {loading ? (
                          <span className="flex items-center justify-center gap-2">
                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                            Verifying...
                          </span>
                        ) : (
                          "Verify OTP"
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleSendOTP}
                      disabled={otpLoading || otpExpiresIn > 540}
                      className="w-full text-sm text-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ color: "#4DB64F" }}
                    >
                      {otpLoading ? "Sending..." : "Resend OTP"}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* Orders List - Only show when authenticated */}
        {authStep === "authenticated" && (
          <>
            {loading ? (
              <div
                className="text-center py-12 transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                <div className="inline-block w-8 h-8 border-4 border-[#4DB64F] border-t-transparent rounded-full animate-spin mb-4"></div>
                <p>Loading orders...</p>
              </div>
            ) : orders.length === 0 ? (
              <div
                className="border rounded-lg sm:rounded-xl shadow-sm p-6 sm:p-8 text-center transition-colors"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                {error ? (
                  <p
                    className="mb-3 sm:mb-4 text-sm transition-colors"
                    style={{ color: "#fca5a5" }}
                  >
                    {error}
                  </p>
                ) : (
                  <p
                    className="mb-3 sm:mb-4 text-sm transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Enter your email or phone number above to view your orders
                  </p>
                )}
                <button
                  onClick={() => router.push("/design")}
                  className="px-4 py-2.5 sm:px-6 sm:py-3 bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] transition-all duration-200 font-semibold text-sm shadow-md hover:shadow-lg active:scale-[0.98]"
                >
                  Start Designing
                </button>
              </div>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {orders.map((order) => {
                  const statusColor = getStatusColor(order.order_status);
                  return (
                    <div
                      key={order._id}
                      className="border rounded-lg sm:rounded-xl shadow-sm transition-all duration-200 hover:shadow-lg overflow-hidden"
                      style={{
                        backgroundColor: "var(--card-bg)",
                        borderColor: "var(--border-color)",
                        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor =
                          "rgba(77, 182, 79, 0.3)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor =
                          "var(--border-color)";
                      }}
                    >
                      <div className="flex flex-col md:flex-row">
                        {/* Left Side - Image */}
                        <div
                          className="w-full md:w-80 lg:w-96 h-48 sm:h-56 md:h-auto shrink-0 border-b md:border-b-0 md:border-r transition-colors"
                          style={{
                            borderColor: "var(--border-color)",
                            backgroundColor: "var(--input-bg)",
                          }}
                        >
                          {order.bottle_snapshot || order.label_image ? (
                            <img
                              src={order.bottle_snapshot || order.label_image}
                              alt="Order preview"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <p
                                className="text-sm transition-colors"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Image Label
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Right Side - Order Information */}
                        <div className="flex-1 p-3 sm:p-4 md:p-5 flex flex-col min-w-0">
                          {/* Order Header */}
                          <div className="mb-3 sm:mb-4">
                            <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1 sm:mb-2">
                              <h3
                                className="text-base sm:text-lg font-semibold transition-colors truncate"
                                style={{ color: "var(--text-primary)" }}
                              >
                                Order #{order.order_id}
                              </h3>
                              <span
                                className="px-2 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-xs font-medium shrink-0"
                                style={{
                                  backgroundColor: statusColor.bg,
                                  color: statusColor.text,
                                }}
                              >
                                {order.order_status
                                  .replace("_", " ")
                                  .toUpperCase()}
                              </span>
                            </div>
                            <p
                              className="text-xs sm:text-sm transition-colors"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Placed on{" "}
                              {new Date(order.createdAt).toLocaleDateString()}
                            </p>
                          </div>

                          {/* Order Details Row */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4 mb-3 sm:mb-4">
                            <div>
                              <p
                                className="text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1 transition-colors"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Quantity
                              </p>
                              <p
                                className="text-sm sm:text-base font-semibold transition-colors"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {order.quantity} bottles
                              </p>
                            </div>
                            <div>
                              <p
                                className="text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1 transition-colors"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Payment Status
                              </p>
                              <p
                                className="text-sm sm:text-base font-semibold capitalize transition-colors"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {order.payment_status}
                              </p>
                            </div>
                            <div className="col-span-2 sm:col-span-1">
                              <p
                                className="text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1 transition-colors"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Shipping
                              </p>
                              <p
                                className="text-xs sm:text-sm font-semibold transition-colors truncate"
                                style={{ color: "var(--text-primary)" }}
                                title={`${order.shipping_address?.city || order.shipping_address?.full_name || "N/A"}, ${order.shipping_address?.country || "N/A"}`}
                              >
                                {order.shipping_address?.city ||
                                  order.shipping_address?.full_name ||
                                  "N/A"}
                                , {order.shipping_address?.country || "N/A"}
                              </p>
                            </div>
                          </div>

                          {/* Contact Information */}
                          {order.shipping_address && (
                            <div className="mb-3 sm:mb-4">
                              <p
                                className="text-[10px] sm:text-xs font-medium mb-1 sm:mb-2 transition-colors"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Contact
                              </p>
                              <div className="space-y-0.5 sm:space-y-1 text-xs sm:text-sm">
                                {order.shipping_address.email && (
                                  <p
                                    className="transition-colors"
                                    style={{ color: "var(--text-primary)" }}
                                  >
                                    <span
                                      style={{ color: "var(--text-muted)" }}
                                    >
                                      Email:
                                    </span>{" "}
                                    {order.shipping_address.email}
                                  </p>
                                )}
                                {order.shipping_address.phone && (
                                  <p
                                    className="transition-colors"
                                    style={{ color: "var(--text-primary)" }}
                                  >
                                    <span
                                      style={{ color: "var(--text-muted)" }}
                                    >
                                      Phone:
                                    </span>{" "}
                                    {order.shipping_address.phone}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Bottom Section - Price and Actions */}
                          <div
                            className="mt-auto pt-3 sm:pt-4 border-t flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2"
                            style={{ borderColor: "var(--border-color)" }}
                          >
                            <button
                              onClick={() =>
                                router.push(`/orders/repeat/${order._id}`)
                              }
                              className="px-3 py-2 sm:px-4 bg-[#4DB64F] hover:bg-[#45a049] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2 text-xs sm:text-sm"
                            >
                              <svg
                                className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                                />
                              </svg>
                              Repeat Order
                            </button>
                            <div
                              className="px-3 py-2 border rounded-lg font-semibold text-sm text-center sm:text-left"
                              style={{
                                backgroundColor: "var(--card-bg)",
                                borderColor: "#3b82f6",
                                color: "#3b82f6",
                              }}
                            >
                              ${order.total_price.toFixed(2)}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );

  return isMobileLayout ? (
    <div
      className="flex flex-col h-screen transition-colors"
      style={{ backgroundColor: "var(--background)" }}
    >
      <header
        className="flex shrink-0 items-center justify-between h-12 sm:h-14 px-3 sm:px-4 border-b min-h-[48px]"
        style={{
          backgroundColor: "var(--card-bg)",
          borderColor: "var(--border-color)",
        }}
      >
        <button
          type="button"
          onClick={() => router.push("/")}
          className="flex items-center shrink-0 min-w-[44px] min-h-[44px] -m-2 p-2 rounded-lg active:opacity-80"
          aria-label="Home"
        >
          <Image
            src="/logo.jpg"
            alt="Logo"
            width={90}
            height={36}
            className="h-7 w-auto sm:h-8 object-contain"
          />
        </button>
        <button
          type="button"
          onClick={() => router.push("/cart")}
          className="relative flex items-center gap-1.5 min-w-[44px] min-h-[44px] py-2 px-3 rounded-lg transition-colors active:opacity-80 touch-manipulation"
          style={{ color: "var(--text-primary)" }}
          aria-label={
            cartItems.length > 0 ? `Cart, ${cartItems.length} items` : "Cart"
          }
        >
          <ShoppingCart className="w-6 h-6 shrink-0" />
          <span className="text-xs font-medium hidden sm:inline">Cart</span>
          {cartItems.length > 0 && (
            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-bold text-white bg-green-500">
              {cartItems.length > 99 ? "99+" : cartItems.length}
            </span>
          )}
        </button>
      </header>
      <main className="flex-1 overflow-y-auto relative min-w-0">
        {ordersContent}
      </main>
      <nav
        className="flex shrink-0 border-t py-1.5"
        style={{
          backgroundColor: "var(--card-bg)",
          borderColor: "var(--border-color)",
        }}
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === "my-orders";
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => router.push(item.path)}
              className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 min-w-0 transition-colors"
              style={{ color: isActive ? "#4DB64F" : "var(--text-muted)" }}
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden />
              <span className="text-[10px] font-medium truncate w-full text-center leading-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  ) : (
    <div
      className="flex flex-col h-screen transition-colors"
      style={{ backgroundColor: "var(--background)" }}
    >
      <Header />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="hidden lg:flex h-full min-h-0 shrink-0 self-stretch flex-col">
          <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
        <main className="flex-1 overflow-y-auto relative min-w-0">
          {ordersContent}
        </main>
      </div>
    </div>
  );
}
