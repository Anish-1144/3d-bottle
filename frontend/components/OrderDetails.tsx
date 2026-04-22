"use client";

import { useState, useEffect } from "react";
import {
  Package,
  Download,
  RotateCw,
  Eye,
  Truck,
  ExternalLink,
  Printer,
  Mail,
} from "lucide-react";
import BottleMultiAngleView from "./BottleMultiAngleView";
import { shippingAPI, pricingAPI } from "@/lib/api";

interface OrderDetailsProps {
  order: any;
  onStatusUpdate: (orderId: string, status: string) => void;
  loading?: boolean;
}

export default function OrderDetails({
  order,
  onStatusUpdate,
  loading,
}: OrderDetailsProps) {
  const [updating, setUpdating] = useState(false);
  const [labelZoom, setLabelZoom] = useState(100);
  const [dispatching, setDispatching] = useState(false);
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
  const [dispatchError, setDispatchError] = useState("");

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      case "preparing":
        return "bg-blue-100 text-blue-800";
      case "dispatched":
        return "bg-purple-100 text-purple-800";
      case "in_transit":
        return "bg-indigo-100 text-indigo-800";
      case "delivered":
        return "bg-green-100 text-green-800";
      case "pending_production":
        return "bg-orange-100 text-orange-800";
      case "printing":
        return "bg-blue-100 text-blue-800";
      case "packed":
        return "bg-purple-100 text-purple-800";
      case "shipped":
        return "bg-green-100 text-green-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  // Handle dispatch order
  const handleDispatch = async () => {
    if (!order.selectedCarrier) {
      setDispatchError("No carrier selected for this order");
      return;
    }

    if (!order.shipping_address || !order.shipping_address.cityId) {
      setDispatchError(
        "Invalid shipping address. Missing city/state/country IDs.",
      );
      return;
    }

    setDispatching(true);
    setDispatchError("");

    try {
      // Calculate shipment items
      const totalQuantity = order.quantity;
      const cases = Math.ceil(totalQuantity / boxConfig.bottlesPerCase);
      const totalWeight = Math.ceil(cases * boxConfig.weightPerCase);

      // Format phone number (remove non-digits, limit to 10)
      const phone = (order.shipping_address.phone || "")
        .replace(/\D/g, "")
        .slice(0, 10);

      const dispatchRequest = {
        ShipmentCustomers: [
          {
            CustomerId: 0,
            Name:
              order.shipping_address.full_name ||
              order.shipping_address.company_name,
            Address:
              order.shipping_address.address || order.shipping_address.address1,
            City:
              order.shipping_address.cityName || order.shipping_address.city,
            CityId: order.shipping_address.cityId,
            StateId: order.shipping_address.stateId,
            countryId: order.shipping_address.countryId,
            State:
              order.shipping_address.stateName || order.shipping_address.state,
            PostalCode:
              order.shipping_address.postalCode || order.shipping_address.zip,
            Email: order.shipping_address.email,
            Phone: phone,
            IsShipFrom: false,
            IsBillTo: false,
          },
        ],
        ShipmentItems: [
          {
            Quantity: cases,
            Width: boxConfig.boxWidth,
            Length: boxConfig.boxLength,
            Height: boxConfig.boxHeight,
            Weight: totalWeight,
            IsStackable: true,
            IsDangerous: false,
            ShipmentContainsDGItems: [],
          },
        ],
        SelectedCarrier: order.selectedCarrier,
        PONumber: order.order_id,
        ReferenceNumber: `BOTTLE-LABEL-${order.order_id}`,
      };

      const response = await shippingAPI.createDispatch(
        order._id,
        dispatchRequest,
      );

      if (response.Success && response.ShipmentResponse) {
        // Update order status to dispatched
        await onStatusUpdate(order._id, "dispatched");
        // Reload page to show updated shipment info
        window.location.reload();
      } else {
        setDispatchError(response.ErrorMessage || "Failed to dispatch order");
      }
    } catch (error: any) {
      console.error("Dispatch error:", error);
      setDispatchError(error.message || "Failed to dispatch order");
    } finally {
      setDispatching(false);
    }
  };

  // Print label from BolPath
  const handlePrintLabel = () => {
    if (order.shipment?.BolPath) {
      window.open(order.shipment.BolPath, "_blank");
    }
  };

  const handleStatusChange = async (
    e: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    const newStatus = e.target.value;
    setUpdating(true);
    try {
      await onStatusUpdate(order._id, newStatus);
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div
        className="p-8 flex items-center justify-center min-h-screen"
        style={{ backgroundColor: "#ededed" }}
      >
        <div className="text-lg text-gray-700">Loading order details...</div>
      </div>
    );
  }

  const isPickup =
    order.delivery_method === "pickup" ||
    order.shipping_method === "pickup" ||
    (!order.selectedCarrier && !order.shipment?.ShipmentId && order.delivery_method !== "local_delivery");
  const isLocalDelivery = order.delivery_method === "local_delivery";
  const customerEmail =
    order.shipping_address?.email || order.shipping_address?.Email || "";
  const bottleType =
    order.order_type === "company_label" ? "Standard bottle" : "Custom bottle";

  // Get cap color from order (design may be populated or nested under design_id)
  const design = order.design_id;
  const designJson =
    design?.design_json || (typeof design === "object" ? design : null);
  const isStandardBottleOrder =
    order.order_type === "company_label" ||
    designJson?.isCompanyStandard === true;
  const capColor =
    (designJson && (designJson.capColor ?? designJson.cap_color)) ||
    (design && (design.capColor ?? design.cap_color)) ||
    order.capColor ||
    "#6226EF";
  const capColorHex =
    typeof capColor === "string" && capColor.startsWith("#")
      ? capColor
      : `#${capColor || "6226EF"}`;

  // Function to get color name from hex
  const getColorName = (hex: string): string => {
    const colorMap: { [key: string]: string } = {
      "#ffffff": "White",
      "#000000": "Black",
      "#ff0000": "Red",
      "#00ff00": "Green",
      "#0000ff": "Blue",
      "#ffff00": "Yellow",
      "#ff00ff": "Magenta",
      "#00ffff": "Cyan",
      "#808080": "Gray",
      "#ffa500": "Orange",
      "#800080": "Purple",
      "#6226EF": "Custom",
    };

    const normalizedHex = hex.toLowerCase();
    return colorMap[normalizedHex] || "Custom";
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const handleZoomIn = () => {
    setLabelZoom((prev) => Math.min(prev + 10, 200));
  };

  const handleZoomOut = () => {
    setLabelZoom((prev) => Math.max(prev - 10, 50));
  };

  const handleDownloadPDF = async () => {
    if (order.print_pdf) {
      // If PDF already exists, download it directly
      const link = document.createElement("a");
      link.href = order.print_pdf;
      link.download = `label-${order.order_id || "label"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (order.label_image) {
      // Convert image to PDF using canvas and jsPDF approach
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = order.label_image;

        img.onload = () => {
          // Create a canvas to get image data
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) return;

          canvas.width = img.width;
          canvas.height = img.height;
          ctx.drawImage(img, 0, 0);

          // Convert canvas to data URL
          const imgData = canvas.toDataURL("image/png");

          // Create a new window with the image and use browser's print to PDF
          const printWindow = window.open("", "_blank");
          if (printWindow) {
            printWindow.document.write(`
              <html>
                <head>
                  <title>Label PDF</title>
                  <style>
                    body { margin: 0; padding: 20px; }
                    img { max-width: 100%; height: auto; }
                  </style>
                </head>
                <body>
                  <img src="${imgData}" alt="Label" />
                </body>
              </html>
            `);
            printWindow.document.close();

            // Wait for image to load, then trigger print
            setTimeout(() => {
              printWindow.print();
            }, 250);
          } else {
            // Fallback: download image directly if popup blocked
            const link = document.createElement("a");
            link.href = order.label_image;
            link.download = `label-${order.order_id || "label"}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        };

        img.onerror = () => {
          // Fallback: download image directly
          const link = document.createElement("a");
          link.href = order.label_image;
          link.download = `label-${order.order_id || "label"}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        };
      } catch (error) {
        console.error("Error downloading PDF:", error);
        // Fallback: download image directly
        const link = document.createElement("a");
        link.href = order.label_image;
        link.download = `label-${order.order_id || "label"}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    }
  };

  return (
    <div className="p-2 min-h-screen" style={{ backgroundColor: "#ededed" }}>
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top Section Header */}
        <div className="mb-2">
          <h1 className="text-lg sm:text-2xl font-bold text-gray-800">Order Details</h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1 break-all">{order.order_id}</p>
        </div>

        {/* TOP SECTION — 2 Column Grid (col-span-7 | col-span-3) */}
        <div className="grid grid-cols-10 gap-4">
          {/* LEFT PANEL — "Order Information" + "Shipment Info" below (col-span-7) */}
          <div className="col-span-10 lg:col-span-7 space-y-4">
            {/* Shipping Address */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 sm:p-6 min-w-0">
              <h2 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 sm:mb-4">
                SHIPPING ADDRESS
              </h2>
              <div className="border-b border-gray-200 mb-2 sm:mb-4" />
              {order.shipping_address ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-1 sm:gap-x-4 sm:gap-y-1.5 text-xs sm:text-sm">
                  {(order.shipping_address.full_name ||
                    order.shipping_address.company_name) && (
                    <div className="col-span-2 lg:col-span-1">
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">
                        Name / Company
                      </p>
                      <p
                        className="font-semibold text-gray-800 truncate text-xs sm:text-base"
                        title={[
                          order.shipping_address.full_name,
                          order.shipping_address.company_name,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {[
                          order.shipping_address.full_name,
                          order.shipping_address.company_name,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  )}
                  {order.shipping_address.email && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Email</p>
                      <p
                        className="font-semibold text-gray-800 truncate text-xs sm:text-sm"
                        title={order.shipping_address.email}
                      >
                        {order.shipping_address.email}
                      </p>
                    </div>
                  )}
                  {order.shipping_address.phone && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Phone</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.phone}
                      </p>
                    </div>
                  )}
                  {(order.shipping_address.address ||
                    order.shipping_address.address1) && (
                    <div className="col-span-2 lg:col-span-1">
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Address</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.address ||
                          order.shipping_address.address1}
                      </p>
                    </div>
                  )}
                  {order.shipping_address.address2 && (
                    <div className="col-span-2 lg:col-span-1">
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">
                        Address 2
                      </p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.address2}
                      </p>
                    </div>
                  )}
                  {(order.shipping_address.cityName ||
                    order.shipping_address.city) && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">City</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.cityName ||
                          order.shipping_address.city}
                      </p>
                    </div>
                  )}
                  {(order.shipping_address.stateName ||
                    order.shipping_address.state) && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">State</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.stateName ||
                          order.shipping_address.state}
                      </p>
                    </div>
                  )}
                  {(order.shipping_address.postalCode ||
                    order.shipping_address.zip) && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">
                        Postal Code
                      </p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.postalCode ||
                          order.shipping_address.zip}
                      </p>
                    </div>
                  )}
                  {(order.shipping_address.countryName ||
                    order.shipping_address.country) && (
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Country</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-sm">
                        {order.shipping_address.countryName ||
                          order.shipping_address.country}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-gray-500">
                  No shipping address on this order.
                </p>
              )}
            </div>

            {/* Shipping Address (65%) + Shipment Info (35%) — same row */}
            <div className="grid grid-cols-1 lg:grid-cols-[13fr_7fr] gap-4 w-full">
              {/* 65% — Order Information */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                <h2 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 sm:mb-4">
                  ORDER INFORMATION
                </h2>
                <div className="border-b border-gray-200 mb-2 sm:mb-4" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3 sm:gap-4">
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="text-[10px] sm:text-xs text-gray-500 shrink-0">Quantity</p>
                    <p className="font-semibold text-gray-800 text-xs sm:text-base whitespace-nowrap truncate" title={`${order.quantity} Bottles`}>
                      {order.quantity} Bottles
                    </p>
                  </div>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="text-[10px] sm:text-xs text-gray-500 shrink-0">Total Price</p>
                    <p className="font-semibold text-gray-800 text-xs sm:text-base whitespace-nowrap">
                      ${order.total_price?.toFixed(2) || "0.00"}
                    </p>
                  </div>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="text-[10px] sm:text-xs text-gray-500 shrink-0">Payment Status</p>
                    <span
                      className={`inline-flex w-fit px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold shrink-0 ${
                        order.payment_status === "success" ||
                        order.payment_status === "Success"
                          ? "bg-green-100 text-green-600"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {order.payment_status || "Pending"}
                    </span>
                  </div>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="text-[10px] sm:text-xs text-gray-500 shrink-0">Order Date</p>
                    <p className="font-semibold text-gray-800 text-xs sm:text-base whitespace-nowrap">
                      {formatDate(order.createdAt || order.created_at)}
                    </p>
                  </div>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="text-[10px] sm:text-xs text-gray-500 shrink-0">Bottle Type</p>
                    <span
                      className={`inline-flex w-fit px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold shrink-0 ${
                        order.order_type === "company_label"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {bottleType}
                    </span>
                  </div>
                </div>
              </div>

              {/* 35% — Shipment/Delivery Information */}
              {isPickup ? (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                  <h2 className="text-[10px] sm:text-sm font-semibold uppercase tracking-wide text-gray-500 mb-1.5 sm:mb-2">
                    DELIVERY
                  </h2>
                  <div className="border-b border-gray-200 mb-1.5 sm:mb-2"></div>
                  <p className="text-xs sm:text-sm text-gray-600 font-medium">
                    Pick-up (no shipment)
                  </p>
                  <p className="text-[10px] sm:text-xs text-gray-500 mt-1">
                    Send mail to customer when order is ready for pickup.
                  </p>
                </div>
              ) : isLocalDelivery ? (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                  <h2 className="text-[10px] sm:text-sm font-semibold uppercase tracking-wide text-gray-500 mb-1.5 sm:mb-2">
                    DELIVERY
                  </h2>
                  <div className="border-b border-gray-200 mb-1.5 sm:mb-2"></div>
                  <p className="text-xs sm:text-sm text-gray-600 font-medium">
                    Local Delivery (Regina, SK)
                  </p>
                  <p className="text-[10px] sm:text-xs text-gray-500 mt-1">
                    No carrier shipment. Schedule and complete delivery locally in Regina, SK. Update status when delivered.
                  </p>
                </div>
              ) : order.shipment && order.shipment.ShipmentId ? (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                  <h2 className="text-[10px] sm:text-sm font-semibold uppercase tracking-wide text-gray-500 mb-1.5 sm:mb-2">
                    SHIPMENT INFO
                  </h2>
                  <div className="border-b border-gray-200 mb-1.5 sm:mb-2"></div>
                  <div className="space-y-2 text-xs sm:text-sm">
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Carrier</p>
                      <p
                        className="font-semibold text-gray-800 text-xs sm:text-sm"
                        title={
                          order.shipment.CarrierName ||
                          order.selectedCarrier?.CarrierName
                        }
                      >
                        {order.shipment.CarrierName ||
                          order.selectedCarrier?.CarrierName ||
                          "—"}
                        {order.selectedCarrier?.ServiceName
                          ? ` · ${order.selectedCarrier.ServiceName}`
                          : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Status</p>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[10px] sm:text-sm font-semibold ${getStatusColor(order.order_status)}`}
                      >
                        {order.order_status.replace("_", " ").toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {order.shipment.TrackingUrl && (
                      <a
                        href={order.shipment.TrackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-blue-600 hover:text-blue-700 text-xs sm:text-sm font-medium"
                      >
                        <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        <span>Track Shipment</span>
                      </a>
                    )}
                    {order.shipment.BolPath && (
                      <button
                        onClick={handlePrintLabel}
                        className="flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition-colors font-semibold text-xs sm:text-sm bg-green-500 hover:bg-green-600 text-white"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Print Label</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : order.selectedCarrier && !order.shipment?.ShipmentId ? (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                  <h2 className="text-[10px] sm:text-sm font-semibold uppercase tracking-wide text-gray-500 mb-1.5 sm:mb-2">
                    SHIPMENT INFO
                  </h2>
                  <div className="border-b border-gray-200 mb-1.5 sm:mb-2"></div>
                  <p className="text-xs sm:text-sm text-gray-600 mb-1.5 sm:mb-2">
                    No shipment yet. Dispatch from the right.
                  </p>
                  <div className="space-y-2 text-xs sm:text-sm">
                    <div>
                      <p className="text-gray-500 mb-0.5 text-[10px] sm:text-sm">Carrier</p>
                      <p className="font-semibold text-gray-800 text-xs sm:text-base">
                        {order.selectedCarrier.CarrierName} ·{" "}
                        {order.selectedCarrier.ServiceName}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 min-w-0">
                  <h2 className="text-[10px] sm:text-sm font-semibold uppercase tracking-wide text-gray-500 mb-1.5 sm:mb-2">
                    SHIPMENT INFO
                  </h2>
                  <div className="border-b border-gray-200 mb-1.5 sm:mb-2"></div>
                  <p className="text-xs sm:text-sm text-gray-600">
                    No carrier or shipment info yet.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANEL — "Update Status + Download" (col-span-3) */}
          <div className="col-span-10 lg:col-span-3 space-y-4">
            {/* Update Status */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3 sm:p-5 min-h-[88px]">
              <h3 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 sm:mb-3">
                Update Status
              </h3>
              <div className="relative">
                <select
                  value={order.order_status}
                  onChange={handleStatusChange}
                  disabled={updating}
                  className="w-full min-h-[40px] sm:min-h-[44px] pl-3 sm:pl-4 pr-10 py-2 sm:py-3 rounded-lg border-2 border-gray-200 bg-gray-50 text-gray-800 font-medium text-xs sm:text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:bg-white cursor-pointer transition-colors hover:border-gray-300 hover:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="pending">Pending</option>
                  <option value="preparing">Preparing</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="in_transit">In Transit</option>
                  <option value="delivered">Delivered</option>
                  <option value="pending_production">Pending Production</option>
                  <option value="printing">Printing</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </div>
              </div>
              {updating && (
                <p className="text-xs text-gray-500 mt-2">Updating...</p>
              )}
            </div>

            {/* Pickup: show only "Send mail to customer for pickup" */}
            {isPickup ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 text-center">
                  Pickup Order
                </h3>
                <p className="text-xs text-gray-600 mb-3 text-center">
                  No dispatcher or shipment. Send mail to customer when order is
                  ready for pickup.
                </p>
                {customerEmail ? (
                  <a
                    href={`mailto:${customerEmail}?subject=Your order ${order.order_id} is ready for pickup`}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg transition-colors font-semibold text-sm bg-emerald-600 hover:bg-emerald-700 text-white no-underline"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Send mail to customer for pickup</span>
                  </a>
                ) : (
                  <p className="text-xs text-amber-600 text-center">
                    No customer email on order.
                  </p>
                )}
              </div>
            ) : isLocalDelivery ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 text-center">
                  Local Delivery (Regina, SK)
                </h3>
                <p className="text-xs text-gray-600 mb-3 text-center">
                  No carrier dispatch. Schedule delivery to customer address in Regina, SK. Use status dropdown to mark as delivered when complete.
                </p>
              </div>
            ) : (
              <>
                {/* Dispatch Order Button — only for shipping */}
                {order.selectedCarrier &&
                  (order.order_status === "pending" ||
                    order.order_status === "preparing") &&
                  !order.shipment?.ShipmentId && (
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 text-center">
                        Dispatch Order
                      </h3>
                      {dispatchError && (
                        <div className="mb-2 p-2 rounded text-xs text-red-600 bg-red-50 border border-red-200">
                          {dispatchError}
                        </div>
                      )}
                      <button
                        onClick={handleDispatch}
                        disabled={dispatching}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg transition-colors text-white font-semibold text-sm bg-blue-500 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Truck className="w-4 h-4" />
                        <span>
                          {dispatching ? "Dispatching..." : "Dispatch Order"}
                        </span>
                      </button>
                      <p className="text-xs text-gray-500 mt-2 text-center">
                        Carrier: {order.selectedCarrier.CarrierName}{" "}
                        {order.selectedCarrier.ServiceName}
                      </p>
                    </div>
                  )}

                {/* Track Shipment — only show when order is dispatched and tracking URL is available */}
                {order.shipment?.TrackingUrl && (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 text-center">
                      Track Shipment
                    </h3>
                    {order.shipment?.TrackingNumber && (
                      <p className="text-xs text-gray-600 mb-2 break-all">
                        {order.shipment.TrackingNumber}
                      </p>
                    )}
                    <a
                      href={order.shipment.TrackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg transition-colors font-semibold text-sm bg-blue-500 hover:bg-blue-600 text-white no-underline"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Track Shipment</span>
                    </a>
                    <p className="text-xs text-green-600 mt-1.5 text-center font-medium">
                      Tracking available
                    </p>
                  </div>
                )}
              </>
            )}

            {/* Download Files — always in right panel */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2 text-center">
                Download Files
              </h3>
              {order.print_pdf ? (
                <a
                  href={order.print_pdf}
                  download
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg transition-colors text-white font-semibold text-sm bg-green-500 hover:bg-green-600"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Print PDF</span>
                </a>
              ) : (
                <p className="text-xs text-gray-500 text-center">
                  No PDF available
                </p>
              )}
            </div>
          </div>
        </div>

        {/* MIDDLE SECTION — 2 Column Grid (col-span-4 | col-span-6) */}
        <div className="grid grid-cols-10 gap-4">
          {/* LEFT COLUMN (col-span-4) */}
          {!isStandardBottleOrder && (
            <div className="col-span-10 lg:col-span-4 space-y-4">
            {/* Block 1 — Cap Colour card */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-2">
                Cap Colour
              </h2>
              <div className="border-b border-gray-200 mb-4"></div>
              <div className="flex items-center gap-4">
                <div
                  className="w-12 h-12 rounded-lg border-2 border-gray-300 shrink-0"
                  style={{ backgroundColor: capColorHex }}
                />
                <div className="flex-1">
                  <p className="text-sm text-gray-500 mb-0.5">Colour name</p>
                  <p className="text-sm font-semibold text-gray-800 mb-1">
                    {getColorName(capColorHex)}
                  </p>
                  <p className="text-xs font-mono text-gray-600">
                    {capColorHex.toUpperCase()}
                  </p>
                </div>
              </div>
            </div>

            {/* Block 3 — "Label" Section */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  LABEL
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    onClick={handleZoomIn}
                    className="p-1.5 rounded hover:bg-gray-100 transition-colors text-gray-600"
                    title="Zoom In"
                  >
                    <span className="text-lg font-bold">+</span>
                  </button>
                  <button
                    onClick={handleZoomOut}
                    className="p-1.5 rounded hover:bg-gray-100 transition-colors text-gray-600"
                    title="Zoom Out"
                  >
                    <span className="text-lg font-bold">−</span>
                  </button>
                </div>
              </div>
              {order.label_image ? (
                <>
                  <div className="border border-gray-200 rounded-lg overflow-hidden bg-white relative mb-3">
                    <div
                      className="flex items-center justify-center p-2"
                      style={{
                        width: "100%",
                        height: "100%",
                        minHeight: "120px",
                      }}
                    >
                      <div
                        style={{
                          transform: `scale(${labelZoom / 100})`,
                          transformOrigin: "center",
                          transition: "transform 0.2s ease",
                          width: "672px",
                          height: "192px",
                        }}
                      >
                        <img
                          src={order.label_image}
                          alt="Label design"
                          style={{
                            width: "672px",
                            height: "192px",
                            objectFit: "contain",
                            display: "block",
                          }}
                          className="rounded"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleDownloadPDF}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg transition-colors text-white font-semibold text-xs bg-green-500 hover:bg-green-600"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download as PDF</span>
                    </button>
                    <button
                      onClick={() => window.open(order.label_image, "_blank")}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg transition-colors text-gray-700 font-semibold text-xs bg-gray-100 hover:bg-gray-200 border border-gray-300"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-center text-gray-500 py-4">
                  No label image
                </p>
              )}

              {/* Order notes — always shown at bottom of LABEL section */}
              <div className="mt-4 pt-4 border-t border-gray-200">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                  Notes
                </p>
                {order.notes && String(order.notes).trim() !== "" ? (
                  <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">
                    {order.notes}
                  </p>
                ) : (
                  <p className="text-sm text-gray-400 italic">No notes</p>
                )}
              </div>
            </div>
          </div>
          )}

          {/* RIGHT COLUMN — "Design Preview" (col-span-6) */}
          {!isStandardBottleOrder && (
            <div className="col-span-10 lg:col-span-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    DESIGN PREVIEW
                  </h3>
                  <div className="flex items-center gap-1 text-gray-500">
                    <RotateCw className="w-4 h-4" />
                    <span className="text-xs font-semibold">360°</span>
                  </div>
                </div>
                <div className="bg-gray-50 border border-gray-200 rounded-lg min-h-[610px] flex items-center justify-center relative">
                  {order.label_image ? (
                    <>
                      {(() => {
                        console.log(
                          "[OrderDetails] Rendering BottleMultiAngleView with label image:",
                          {
                            hasLabelImage: !!order.label_image,
                            labelImageType: typeof order.label_image,
                            labelImagePreview: order.label_image.substring(
                              0,
                              100,
                            ),
                            labelImageLength: order.label_image.length,
                            capColor: capColorHex,
                            orderId: order.order_id || order._id,
                          },
                        );
                        return null;
                      })()}
                      <BottleMultiAngleView
                        labelImage={order.label_image}
                        capColor={capColorHex}
                        height="700px"
                        showInstructions={false}
                      />
                    </>
                  ) : order.bottle_snapshot ? (
                    <img
                      src={order.bottle_snapshot}
                      alt="Bottle preview"
                      className="max-w-full max-h-[600px] rounded-lg"
                    />
                  ) : (
                    <div className="text-center">
                      <p className="text-sm text-gray-400 mb-2">
                        No design preview available
                      </p>
                      <div className="w-32 h-32 mx-auto border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center">
                        <Package className="w-12 h-12 text-gray-300" />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
