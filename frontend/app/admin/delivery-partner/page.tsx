"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminSidebar from "@/components/AdminSidebar";
import AdminHeader from "@/components/AdminHeader";
import { AdminSidebarProvider } from "@/components/AdminSidebarContext";
import { Truck, Loader2, ExternalLink } from "lucide-react";
import { adminAPI } from "@/lib/api";

type Shipper = {
  ShipperID?: number;
  ShipperName?: string;
  Address1?: string;
  CityID?: number;
  StateID?: number;
  CountryID?: number;
  CityName?: string;
  StateName?: string;
  CountryName?: string;
  ZipCode?: string;
  PrimaryPhone?: string;
  SecondaryPhone?: string | null;
  FirstName?: string;
  LastName?: string;
  EmailID?: string;
  SpecialInstruction?: string | null;
  AccountNo?: string | null;
  NotesForPickupDriver?: string | null;
  LabelPages?: number;
  BOLPages?: number;
  IsActive?: boolean;
  OpeningTime?: string | null;
  ClosingTime?: string | null;
  [key: string]: unknown;
};

// Hardcoded shipper/from address (API not used for display for now)
const HARDCODED_SHIPPER: Shipper = {
  ShipperName: "EMERALD WATER INC.",
  Address1: "620 4TH AVE. EAST",
  CityName: "REGINA",
  StateName: "SK",
  CountryName: "CANADA",
  ZipCode: "S4N 4Z5",
  PrimaryPhone: "306-791-2291",
  SecondaryPhone: null,
  FirstName: "Emerald",
  LastName: "Water",
  EmailID: "PAIGE@4SSOLUTIONS.CA",
  SpecialInstruction: null,
  AccountNo: null,
  NotesForPickupDriver: null,
  CityID: 1,
  StateID: 1,
  CountryID: 1,
  LabelPages: 2,
  BOLPages: 2,
  IsActive: true,
  OpeningTime: null,
  ClosingTime: null,
};

export default function AdminDeliveryPartnerPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [shipper, setShipper] = useState<Shipper | null>(HARDCODED_SHIPPER);
  const [shipperLoading, setShipperLoading] = useState(false);
  const [shipperError, setShipperError] = useState<string | null>(null);

  useEffect(() => {
    // Force light theme for admin dashboard
    if (typeof window !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    }

    // Check if admin is logged in
    if (typeof window !== "undefined") {
      const adminToken = localStorage.getItem("adminToken");
      if (!adminToken) {
        router.push("/admin/login");
        return;
      }
    }

    loadData();
  }, [router]);

  // Using hardcoded data for now; API load disabled
  const loadShipper = async () => {
    setShipper(HARDCODED_SHIPPER);
    setShipperError(null);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      await loadShipper();
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: "#ededed" }}
      >
        <div className="text-sm text-gray-700">Loading...</div>
      </div>
    );
  }

  return (
    <AdminSidebarProvider>
      <div
        className="flex h-screen overflow-hidden"
        style={{ backgroundColor: "#ededed" }}
      >
        <AdminSidebar />

        <div className="flex-1 flex flex-col overflow-hidden">
          <AdminHeader />

          <main
            className="flex-1 overflow-y-auto"
            style={{ backgroundColor: "#ededed" }}
          >
            <div className="p-4 sm:p-6 lg:p-8">
              <div className="max-w-7xl mx-auto" dir="ltr">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
                  <h1 className="text-lg sm:text-xl font-bold text-gray-800">Delivery</h1>
                  <div className="bg-white rounded-lg shadow-sm p-2.5 sm:p-3">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-gray-400" />
                      <span className="text-xs sm:text-sm font-medium text-gray-700">
                        Shipping from address
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-sm p-4 sm:p-6 mb-4 sm:mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm sm:text-base font-bold text-gray-800">
                      Shipping From Address
                    </h2>
                    <a
                      href="https://smarttshipping.ca/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Open Smartt Shipping
                    </a>
                  </div>
                  {shipperLoading ? (
                    <div className="flex items-center gap-2 text-xs text-gray-500 py-3">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading...
                    </div>
                  ) : shipperError ? (
                    <div className="py-3 text-xs text-amber-700 bg-amber-50 rounded-lg px-3">
                      {shipperError}
                    </div>
                  ) : shipper ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
                      <div>
                        <span className="text-gray-500">Business/Shipper</span>
                        <p className="font-medium text-gray-900">
                          {shipper.ShipperName || "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-500">Name</span>
                        <p className="font-medium text-gray-900">
                          {shipper.FirstName} {shipper.LastName} 
                        </p>
                      </div>
                      <div className="md:col-span-2">
                        <span className="text-gray-500">Address</span>
                        <p className="font-medium text-gray-900">
                          {shipper.Address1 || "—"}
                          {shipper.CityName ||
                          shipper.StateName ||
                          shipper.CountryName
                            ? `, ${[shipper.CityName, shipper.StateName, shipper.CountryName].filter(Boolean).join(", ")}`
                            : ""}
                          {shipper.ZipCode ? ` ${shipper.ZipCode}` : ""}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-500">Phone</span>
                        <p className="font-medium text-gray-900">
                          {shipper.PrimaryPhone || "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-500">Email</span>
                        <p className="font-medium text-gray-900">
                          {shipper.EmailID || "—"}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 py-2">
                      No shipper address loaded.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </AdminSidebarProvider>
  );
}
