"use client";

import { useState, useRef, useEffect } from "react";
import FigmaColorPicker from "@/components/ui/FigmaColorPicker";
import {
  getCapColorPrice,
  hexToCapColor,
  NATIVE_CAP_HEX,
  type CapColor,
} from "@/lib/pricing";

interface CapColorSelectorProps {
  selectedColor: string;
  onColorChange: (color: string) => void;
}

type PresetCap = CapColor | "orange" | "purple" | "custom";
const PRESET_HEX: Record<string, string> = { ...NATIVE_CAP_HEX };

export default function CapColorSelector({
  selectedColor,
  onColorChange,
}: CapColorSelectorProps) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [selectedOption, setSelectedOption] = useState<PresetCap>("white");
  const capColorSectionRef = useRef<HTMLDivElement>(null);

  const lastSyncedColorRef = useRef<string>(selectedColor);

  // Sync selectedOption from selectedColor when it changes (e.g. from parent). Do NOT set showColorPicker(false) here —
  // otherwise when user clicks the custom/rainbow button we open the picker and this effect immediately closes it.
  useEffect(() => {
    if (lastSyncedColorRef.current === selectedColor) return;
    lastSyncedColorRef.current = selectedColor;
    const norm = selectedColor.replace("#", "").toUpperCase();
    const preset = (
      Object.keys(PRESET_HEX) as Array<keyof typeof PRESET_HEX>
    ).find((k) => PRESET_HEX[k].replace("#", "").toUpperCase() === norm);
    if (preset) {
      setSelectedOption(preset as PresetCap);
    } else {
      setSelectedOption("custom");
    }
  }, [selectedColor]);

  // Close color picker when clicking outside (use section ref so clicking the custom/rainbow button doesn't close it)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const container = capColorSectionRef.current;
      if (container && !container.contains(target)) {
        setShowColorPicker(false);
      }
    };

    if (showColorPicker) {
      const t = setTimeout(() => {
        document.addEventListener("mousedown", handleClickOutside);
      }, 0);
      return () => {
        clearTimeout(t);
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [showColorPicker]);

  const handleColorOptionClick = (option: PresetCap) => {
    setSelectedOption(option);
    const hex = PRESET_HEX[option];
    if (hex) {
      onColorChange(hex);
      setShowColorPicker(false);
    } else if (option === "custom") {
      setShowColorPicker(true);
    }
  };

  const handleCustomColorChange = (color: string) => {
    onColorChange(color);
  };

  const getPriceText = (option: PresetCap): string => {
    if (option === "white") return "Free (White caps included)";
    if (option === "black") return "$0.05 per cap";
    if (option === "blue" || option === "orange" || option === "purple")
      return "$0.08 per cap";
    if (option === "custom") {
      const capColor = hexToCapColor(selectedColor);
      const price = getCapColorPrice(capColor);
      if (price === 0) return "Free";
      return `$${price.toFixed(2)} per cap`;
    }
    return "";
  };

  const swatchSize = "w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14";
  const optionSize = "w-8 h-8 sm:w-9 sm:h-9 md:w-10 md:h-10";

  return (
    <div className="" ref={capColorSectionRef}>
      <label
        className="block text-xs font-medium mb-2 transition-colors"
        style={{ color: "var(--text-secondary)" }}
      >
        Cap Color
      </label>

      {/* Swatch + Text: stack on very small, row on larger */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3">
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <button
            onClick={() => {
              if (selectedOption !== "custom") setSelectedOption("custom");
              setShowColorPicker(!showColorPicker);
            }}
            className={`${swatchSize} rounded-xl border-2 transition-all active:scale-95 sm:hover:scale-105 shadow-md shrink-0 cursor-pointer`}
            style={{
              backgroundColor: selectedColor,
              borderColor: "var(--border-color)",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.1)",
            }}
          />
          <div className="flex-1 min-w-0">
            <div
              className="text-[10px] sm:text-xs mb-0.5 transition-colors cursor-pointer"
              style={{ color: "var(--text-muted)" }}
              onClick={() => {
                if (selectedOption !== "custom") setSelectedOption("custom");
                setShowColorPicker(!showColorPicker);
              }}
            >
              Tap to change cap color
            </div>
            <div
              className="text-[10px] sm:text-xs font-mono mb-0.5 transition-colors truncate"
              style={{ color: "var(--text-primary)" }}
            >
              {selectedColor.toUpperCase()}
            </div>
            <div
              className="text-[10px] sm:text-xs transition-colors"
              style={{ color: "var(--text-muted)" }}
            >
              {getPriceText(selectedOption)}
            </div>
            {selectedOption === "custom" && (
              <p
                className="text-[10px] sm:text-xs mt-1 transition-colors"
                style={{ color: "var(--text-muted)" }}
              >
                Other cap colors available on orders over 3,000 quantity.
              </p>
            )}
          </div>
        </div>

        {/* Color options: wrap on small screens */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {(["white", "black", "blue", "orange", "purple"] as const).map(
            (option) => (
              <button
                key={option}
                data-cap-color-button
                onClick={() => handleColorOptionClick(option)}
                className={`relative ${optionSize} rounded-full border-2 transition-all active:scale-95 sm:hover:scale-105 ${
                  selectedOption === option
                    ? "ring-2 ring-[#4DB64F] scale-110"
                    : ""
                }`}
                style={{
                  backgroundColor:
                    option === "white"
                      ? "#FFFFFF"
                      : option === "black"
                        ? "#000000"
                        : option === "blue"
                          ? "#0000FF"
                          : option === "orange"
                            ? "#FFA500"
                            : "#9370DB",
                  borderColor:
                    selectedOption === option
                      ? "#4DB64F"
                      : "var(--border-color)",
                  boxShadow:
                    selectedOption === option
                      ? "0 0 0 2px rgba(77, 182, 79, 0.2)"
                      : "none",
                }}
                title={
                  option === "white"
                    ? "White – Free"
                    : option === "black"
                      ? "Black – $0.05 per cap"
                      : "– $0.08 per cap"
                }
              >
                {selectedOption === option && (
                  <div className="absolute -top-0.5 -right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 md:w-3 md:h-3 bg-[#4DB64F] rounded-full border-2 border-white" />
                )}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Color Picker (shown when custom is selected or clicked) */}
      {showColorPicker && (
        <div
          className="mb-3 p-2 sm:p-3 rounded-lg border"
          style={{
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          <FigmaColorPicker
            color={selectedColor}
            onChange={handleCustomColorChange}
          />
        </div>
      )}
    </div>
  );
}
