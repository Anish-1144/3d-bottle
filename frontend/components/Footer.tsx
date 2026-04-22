"use client";

import { Loader2 } from "lucide-react";

interface FooterProps {
  onAddToCart?: () => void;
  isAddingToCart?: boolean;
}

export default function Footer({
  onAddToCart,
  isAddingToCart = false,
}: FooterProps) {
  return (
    <footer
      className="border-t px-4 py-3 transition-all shadow-lg"
      style={{
        backgroundColor: "var(--background)",
        borderColor: "var(--border-color)",
        boxShadow:
          "0 -4px 6px -1px rgba(0, 0, 0, 0.1), 0 -2px 4px -1px rgba(0, 0, 0, 0.06)",
      }}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm transition-colors"
        style={{ color: "var(--text-muted)" }}
      >
        <span className="shrink-0 whitespace-nowrap">
          © 2024 Emerald Water. All rights reserved.
        </span>
        <p
          className="flex-1 min-w-0 max-w-2xl text-xs sm:text-sm leading-snug"
          style={{ color: "var(--text-muted)" }}
        >
          Mock-up only; actual label may vary. Label does not wrap fully around
          the bottle. By adding to cart you approve your design; no changes
          after submission.
        </p>
        {onAddToCart && (
          <button
            onClick={onAddToCart}
            disabled={isAddingToCart}
            className="shrink-0 flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] transition-all disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:bg-[#4DB64F] min-w-[130px] ring-2 ring-[#4DB64F]/30 focus:outline-none focus:ring-2 focus:ring-[#4DB64F] focus:ring-offset-2"
            style={{
              boxShadow:
                "0 4px 14px -1px rgba(77, 182, 79, 0.45), 0 2px 8px -1px rgba(77, 182, 79, 0.3)",
            }}
            onMouseEnter={(e) => {
              if (!isAddingToCart) {
                e.currentTarget.style.boxShadow =
                  "0 8px 20px -2px rgba(77, 182, 79, 0.5), 0 4px 10px -2px rgba(77, 182, 79, 0.35)";
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.boxShadow =
                "0 4px 14px -1px rgba(77, 182, 79, 0.45), 0 2px 8px -1px rgba(77, 182, 79, 0.3)";
            }}
          >
            {isAddingToCart ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                <span>Adding...</span>
              </>
            ) : (
              "Add to Cart"
            )}
          </button>
        )}
      </div>
    </footer>
  );
}
