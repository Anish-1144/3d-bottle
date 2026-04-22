"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Layers,
  ShoppingCart,
  Package,
  Loader2,
  ShoppingBag,
  FileText,
} from "lucide-react";
import Bottle3D from "@/components/Bottle3D";
import DesignPanel from "@/components/DesignPanel";

export interface DesignPageMobileProps {
  activeTab: string | null;
  onTabChange: (tab: string | null) => void;
  labelData: any;
  setLabelData: (data: any) => void;
  capColor: string;
  setCapColor: (color: string) => void;
  setLabelTexture: (texture: string | null) => void;
  showColorPicker: string | null;
  setShowColorPicker: (picker: string | null) => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onSaveDesign: () => void;
  saving: boolean;
  currentDesign: any;
  onAddToCart: () => void;
  isAddingToCart?: boolean;
  cartItems?: any[];
  onDesignModeChange?: (mode: "uploaded" | "designed" | null) => void;
}

const BOTTOM_NAV_ITEMS = [
  { id: "label-design", label: "Design", icon: Layers },
  { id: "cart", label: "Cart", icon: ShoppingCart },
  {
    id: "my-orders",
    label: "My Order",
    icon: Package,
    isRoute: true,
    path: "/orders",
  },
  {
    id: "terms",
    label: "Terms",
    icon: FileText,
    isRoute: true,
    path: "/terms",
  },
] as const;

export default function DesignPageMobile({
  activeTab,
  onTabChange,
  labelData,
  setLabelData,
  capColor,
  setCapColor,
  setLabelTexture,
  showColorPicker,
  setShowColorPicker,
  onImageUpload,
  fileInputRef,
  onSaveDesign,
  saving,
  currentDesign,
  onAddToCart,
  isAddingToCart = false,
  cartItems = [],
  onDesignModeChange,
}: DesignPageMobileProps) {
  const router = useRouter();
  const currentTab = activeTab || "label-design";
  const showBottle = currentTab === "label-design";
  const cartCount = cartItems?.length ?? 0;

  const handleNavClick = (item: (typeof BOTTOM_NAV_ITEMS)[number]) => {
    if ("isRoute" in item && item.isRoute && "path" in item && item.path) {
      router.push(item.path);
      return;
    }
    onTabChange(currentTab === item.id ? null : item.id);
  };

  return (
    <div
      className="flex flex-col h-screen w-full overflow-hidden"
      style={{ backgroundColor: "var(--background)" }}
    >
      {/* Navbar: logo + cart (navigates to /cart) */}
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
          aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
        >
          <ShoppingCart className="w-6 h-6 shrink-0" />
          <span className="text-xs font-medium hidden sm:inline">Cart</span>
          {cartCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-bold text-white bg-green-500">
              {cartCount > 99 ? "99+" : cartCount}
            </span>
          )}
        </button>
      </header>

      {/* Main: bottle (only on Design tab) + panel */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {showBottle && (
          <div className="flex-[1_1_50%] min-h-[200px] max-h-[55vh] shrink-0 bg-[#1E1E1E] overflow-hidden">
            <Bottle3D />
          </div>
        )}
        <div
          className={
            showBottle
              ? "flex-[1_1_45%] min-h-0 flex flex-col overflow-hidden"
              : "flex-1 min-h-0 flex flex-col overflow-hidden"
          }
        >
          <DesignPanel
            activeTab={currentTab === "my-orders" ? "label-design" : currentTab}
            onClose={() => onTabChange(null)}
            labelData={labelData}
            setLabelData={setLabelData}
            capColor={capColor}
            setCapColor={setCapColor}
            setLabelTexture={setLabelTexture}
            showColorPicker={showColorPicker}
            setShowColorPicker={setShowColorPicker}
            onImageUpload={onImageUpload}
            fileInputRef={fileInputRef}
            onSaveDesign={onSaveDesign}
            saving={saving}
            currentDesign={currentDesign}
            onAddToCart={onAddToCart}
            isAddingToCart={isAddingToCart}
            cartItems={cartItems}
            onDesignModeChange={onDesignModeChange}
            mobile
          />
        </div>
      </div>

      {/* Add to Cart only - compact row */}
      {currentTab === "label-design" && (
        <div
          className="shrink-0 border-t px-3 py-1.5 flex items-center"
          style={{
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          <button
            type="button"
            onClick={onAddToCart}
            disabled={isAddingToCart}
            className="w-full min-h-[36px] flex items-center justify-center gap-1 rounded-lg font-semibold text-xs text-white bg-[#4DB64F] hover:bg-[#45a049] active:opacity-90 disabled:opacity-70 disabled:cursor-not-allowed transition-colors touch-manipulation"
          >
            {isAddingToCart ? (
              <Loader2
                className="w-3.5 h-3.5 shrink-0 animate-spin"
                aria-hidden
              />
            ) : (
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden />
            )}
            <span>{isAddingToCart ? "Adding..." : "Add to Cart"}</span>
          </button>
        </div>
      )}

      {/* Bottom nav - compact */}
      <nav
        className="flex shrink-0 border-t py-1"
        style={{
          backgroundColor: "var(--card-bg)",
          borderColor: "var(--border-color)",
        }}
      >
        {BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            !("isRoute" in item && item.isRoute) && currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item)}
              className="flex-1 flex flex-col items-center justify-center gap-0 py-1 px-1 min-w-0 transition-colors"
              style={{ color: isActive ? "#4DB64F" : "var(--text-muted)" }}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden />
              <span className="text-[9px] font-medium truncate w-full text-center leading-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
