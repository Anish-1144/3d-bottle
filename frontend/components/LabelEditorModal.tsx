"use client";

/**
 * LabelEditorModal — rewritten with react-konva
 *
 * What disappears entirely:
 *   ✕  canvasUtils.ts          (isPointInElement, getResizeHandle, calculateResize,
 *                                calculateRotation, getElementCorners, getCursorForHandle)
 *   ✕  imageCacheRef           (Konva handles image loading/caching)
 *   ✕  isDragging / isResizing / isRotating state
 *   ✕  handleMouseMove cursor logic
 *   ✕  renderCanvas() + useEffect re-render loop
 *   ✕  All displayScale coordinate conversion math
 *
 * What replaces all of that:
 *   ✓  <Transformer> — one component that gives you 8 resize handles,
 *                       rotate handle, correct cursors, rotated hit detection,
 *                       snap-to-angle, min/max size, keep-ratio — all automatic.
 *   ✓  draggable prop on every node
 *   ✓  onDragEnd / onTransformEnd — two callbacks to sync back to your store
 */

import { useEffect, useRef, useState, useCallback } from "react";
import {
  X,
  ZoomIn,
  ZoomOut,
  Type,
  Image as ImageIcon,
  Undo,
  Redo,
  ChevronDown,
  ChevronUp,
  Layers,
  ArrowUpToLine,
  ArrowDownToLine,
  Trash2,
  Copy,
  FileText,
} from "lucide-react";
import {
  Stage,
  Layer,
  Rect,
  Image as KonvaImage,
  Text,
  Transformer,
  Group,
} from "react-konva";
import type Konva from "konva";
import useImage from "use-image";
import { useLabelEditorStore, LabelElement } from "@/store/useLabelEditorStore";
import FigmaColorPicker from "@/components/ui/FigmaColorPicker";
import NumericInput from "@/components/ui/NumericInput";
import { useThemeStore } from "@/lib/store";

const CANVAS_WIDTH = 2000;
const CANVAS_HEIGHT = 544;
const MOBILE_ZOOM = 0.15;
const MOBILE_BREAKPOINT_PX = 768;

const COMPANY_DESC_TEXT = `Bottled with Superior Quality High pH Alkaline Water
Bottled by/ Embouteillee par:
Emerald Water Inc, Regina, Sk
www.emeraldwater.ca 306-791-2291`;
const COMPANY_DESC_FONT_SIZE = 20;
const COMPANY_DESC_PADDING = 25;

// ─────────────────────────────────────────────────────────────────────────────
// Tiny sub-components so each element controls its own Transformer
// ─────────────────────────────────────────────────────────────────────────────

function ImageNode({
  element,
  isSelected,
  onSelect,
  onChange,
}: {
  element: LabelElement;
  isSelected: boolean;
  onSelect: () => void;
  onChange: (attrs: Partial<LabelElement>) => void;
}) {
  const [img] = useImage(element.data);
  const shapeRef = useRef<Konva.Image>(null);
  const trRef = useRef<Konva.Transformer>(null);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
    }
  }, [isSelected]);

  return (
    <>
      <KonvaImage
        ref={shapeRef}
        image={img}
        x={element.x}
        y={element.y}
        width={element.width}
        height={element.height}
        rotation={0}
        scaleX={element.scaleX}
        scaleY={element.scaleY}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          onChange({ x: e.target.x(), y: e.target.y() });
          useLabelEditorStore.getState().saveHistory();
        }}
        onTransformEnd={() => {
          const node = shapeRef.current!;
          onChange({
            x: node.x(),
            y: node.y(),
            width: node.width() * node.scaleX(),
            height: node.height() * node.scaleY(),
            rotation: 0, // Prevent image rotation - always keep at 0
            scaleX: 1,
            scaleY: 1,
          });
          node.scaleX(1);
          node.scaleY(1);
          node.rotation(0); // Reset rotation to 0
          useLabelEditorStore.getState().saveHistory();
        }}
      />

      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          keepRatio={false}
          boundBoxFunc={(oldBox, newBox) =>
            newBox.width < 10 || newBox.height < 10 ? oldBox : newBox
          }
        />
      )}
    </>
  );
}

function TextNode({
  element,
  isSelected,
  onSelect,
  onChange,
  onDoubleClick,
}: {
  element: LabelElement;
  isSelected: boolean;
  onSelect: () => void;
  onChange: (attrs: Partial<LabelElement>) => void;
  onDoubleClick?: () => void;
}) {
  const shapeRef = useRef<Konva.Text>(null);
  const trRef = useRef<Konva.Transformer>(null);

  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current]);
    }
  }, [isSelected]);

  return (
    <>
      <Text
        ref={shapeRef}
        x={element.x}
        y={element.y}
        width={element.width}
        text={element.data}
        fontSize={element.fontSize ?? 24}
        fontFamily={element.fontFamily ?? "Arial"}
        fontStyle={[element.fontStyle, element.fontWeight]
          .filter(Boolean)
          .join(" ")}
        textDecoration={element.textDecoration ?? "none"}
        align={element.textAlign ?? "left"}
        fill={element.color ?? "#000000"}
        letterSpacing={element.letterSpacing ?? 0}
        rotation={0}
        scaleX={element.scaleX}
        scaleY={element.scaleY}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDblClick={onDoubleClick}
        onDragEnd={(e) => {
          onChange({ x: e.target.x(), y: e.target.y() });
          useLabelEditorStore.getState().saveHistory();
        }}
        onTransformEnd={() => {
          const node = shapeRef.current!;
          onChange({
            x: node.x(),
            y: node.y(),
            width: node.width() * node.scaleX(),
            rotation: 0, // Prevent text rotation - always keep at 0
            scaleX: 1,
            scaleY: 1,
          });
          node.scaleX(1);
          node.scaleY(1);
          node.rotation(0); // Reset rotation to 0
          useLabelEditorStore.getState().saveHistory();
        }}
      />

      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          enabledAnchors={[
            "middle-left",
            "middle-right",
            "top-left",
            "top-right",
            "bottom-left",
            "bottom-right",
          ]}
          boundBoxFunc={(oldBox, newBox) =>
            newBox.width < 20 ? oldBox : newBox
          }
        />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main modal component
// ─────────────────────────────────────────────────────────────────────────────

interface LabelEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport?: (base64Image: string) => void;
}

export default function LabelEditorModal({
  isOpen,
  onClose,
  onExport,
}: LabelEditorModalProps) {
  const { theme } = useThemeStore();
  const stageRef = useRef<Konva.Stage>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [displayScale, setDisplayScale] = useState(0.5);
  const [isMobileView, setIsMobileView] = useState(false);

  // On mobile, default zoom to 15% when modal opens; track mobile view for responsive canvas
  const prevOpenRef = useRef(false);
  useEffect(() => {
    const checkMobile = () => {
      const mobile =
        typeof window !== "undefined" &&
        window.innerWidth < MOBILE_BREAKPOINT_PX;
      setIsMobileView(mobile);
      if (mobile && isOpen && !prevOpenRef.current) {
        setDisplayScale(MOBILE_ZOOM);
      }
      prevOpenRef.current = isOpen;
    };
    checkMobile();
    const mq =
      typeof window !== "undefined"
        ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`)
        : null;
    mq?.addEventListener("change", checkMobile);
    return () => mq?.removeEventListener("change", checkMobile);
  }, [isOpen]);

  const [showTextColorPicker, setShowTextColorPicker] = useState(false);
  const [showBgColorPicker, setShowBgColorPicker] = useState(false);
  const [showDescBgColorPicker, setShowDescBgColorPicker] = useState(false);
  const [showDescFontColorPicker, setShowDescFontColorPicker] = useState(false);
  const [editingElementId, setEditingElementId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [editingPosition, setEditingPosition] = useState({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });
  const [descriptionSelected, setDescriptionSelected] = useState(false);
  const [descriptionSectionOpen, setDescriptionSectionOpen] = useState(true);
  const [layersSectionOpen, setLayersSectionOpen] = useState(true);
  const [imageSectionOpen, setImageSectionOpen] = useState(true);
  const [textSectionOpen, setTextSectionOpen] = useState(true);
  const inlineInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const descGroupRef = useRef<Konva.Group>(null);
  const textEditSectionRef = useRef<HTMLDivElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);

  const {
    backgroundColor,
    descriptionBgColor,
    descriptionFontColor,
    descriptionOrientation,
    descriptionX,
    descriptionY,
    descriptionWidth,
    descriptionHeight,
    elements,
    setBackgroundColor,
    setDescriptionBgColor,
    setDescriptionFontColor,
    setDescriptionOrientation,
    addElement,
    updateElement,
    deleteElement,
    selectElement,
    duplicateElement,
    bringToFront,
    sendToBack,
    moveLayerUp,
    moveLayerDown,
    undo,
    redo,
    canUndo,
    canRedo,
    exportCanvas,
  } = useLabelEditorStore();

  const selectedElement = elements.find((el) => el.selected);

  // ── close color pickers on outside click ──────────────────────────────────
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;

      // Check if click is outside color pickers
      const isClickOnColorPicker = target.closest("[data-color-picker]");
      const isClickOnColorButton = target.closest("[data-color-button]");

      if (!isClickOnColorPicker && !isClickOnColorButton) {
        if (showTextColorPicker) {
          setShowTextColorPicker(false);
        }
        if (showBgColorPicker) {
          setShowBgColorPicker(false);
        }
        if (showDescBgColorPicker) {
          setShowDescBgColorPicker(false);
        }
        if (showDescFontColorPicker) {
          setShowDescFontColorPicker(false);
        }
      }
    };

    if (
      showTextColorPicker ||
      showBgColorPicker ||
      showDescBgColorPicker ||
      showDescFontColorPicker
    ) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [
    showTextColorPicker,
    showBgColorPicker,
    showDescBgColorPicker,
    showDescFontColorPicker,
  ]);

  // ── image upload ─────────────────────────────────────────────────────────
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = CANVAS_WIDTH * 0.8;
        const maxH = CANVAS_HEIGHT * 0.8;
        let { width: w, height: h } = img;
        if (w > maxW || h > maxH) {
          const sc = Math.min(maxW / w, maxH / h);
          w *= sc;
          h *= sc;
        }
        addElement({
          type: "image",
          data,
          x: (CANVAS_WIDTH - w) / 2,
          y: (CANVAS_HEIGHT - h) / 2,
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        });
      };
      img.src = data;
    };
    reader.readAsDataURL(file);
  };

  const handleAddText = () => {
    addElement({
      type: "text",
      x: CANVAS_WIDTH / 2 - 100,
      y: CANVAS_HEIGHT / 2 - 12,
      width: 200,
      height: 24,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      data: "",
      fontSize: 24,
      fontFamily: "Arial",
      color: "#000000",
      textAlign: "center",
      fontWeight: "normal",
      fontStyle: "normal",
      textDecoration: "none",
      letterSpacing: 0,
    });
  };

  // ── handle double click for inline text editing ───────────────────────────
  const handleTextDoubleClick = (element: LabelElement) => {
    if (element.type !== "text") return;

    selectElement(element.id);

    // Calculate position for inline input
    let textX = element.x;
    if (element.textAlign === "center") {
      textX = element.x + element.width / 2;
    } else if (element.textAlign === "right") {
      textX = element.x + element.width;
    }

    // Transform to container-relative coordinates
    if (containerRef.current && stageRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect();
      const stageContainer = stageRef.current.container();
      const stageRect = stageContainer.getBoundingClientRect();
      const containerX =
        stageRect.left -
        containerRect.left +
        textX * displayScale +
        50 * displayScale;
      const containerY =
        stageRect.top -
        containerRect.top +
        element.y * displayScale +
        50 * displayScale;

      setEditingElementId(element.id);
      setEditingText(element.data || "");
      setEditingPosition({
        x: containerX,
        y: containerY,
        width: element.width * displayScale,
        height: element.height * displayScale,
      });

      setTimeout(() => {
        if (inlineInputRef.current) {
          inlineInputRef.current.focus();
          inlineInputRef.current.select();
        }
      }, 10);
    }
  };

  // ── export and close ──────────────────────────────────────────────────────
  const handleExportAndClose = async () => {
    try {
      if (stageRef.current) {
        // Temporarily scale stage to full resolution for export
        const stage = stageRef.current;
        const currentScale = displayScale;
        stage.scale({ x: 1, y: 1 });
        stage.size({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
        const dataURL = stage.toDataURL({ pixelRatio: 1 });
        stage.scale({ x: currentScale, y: currentScale });
        stage.size({
          width: CANVAS_WIDTH * currentScale,
          height: CANVAS_HEIGHT * currentScale,
        });

        if (onExport) {
          onExport(dataURL);
        }
        setTimeout(() => {
          onClose();
        }, 100);
      } else {
        // Fallback to store export
        const base64Image = await exportCanvas();
        if (onExport) {
          onExport(base64Image);
        }
        setTimeout(() => {
          onClose();
        }, 100);
      }
    } catch (error) {
      console.error("Error exporting canvas:", error);
      alert("Error exporting label. Please try again.");
    }
  };

  // ── deselect on stage background click ───────────────────────────────────
  const handleStageClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.target === e.target.getStage() || e.target.name() === "background") {
      selectElement(null);
      setDescriptionSelected(false);
    }
  };

  // When an element is selected, deselect the description block
  useEffect(() => {
    if (selectedElement) setDescriptionSelected(false);
  }, [selectedElement]);

  // When user selects a text element: close Description section (no scroll)
  useEffect(() => {
    if (selectedElement?.type !== "text") return;
    setDescriptionSectionOpen(false);
  }, [selectedElement?.id, selectedElement?.type]);

  // ── keyboard shortcuts ───────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        if (canUndo()) undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === "y" || (e.key === "z" && e.shiftKey))
      ) {
        e.preventDefault();
        if (canRedo()) redo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const activeElement = document.activeElement;
        const isEditingText =
          (activeElement?.tagName === "TEXTAREA" &&
            activeElement?.getAttribute("data-text-edit") !== null) ||
          editingElementId !== null;

        if (selectedElement && !isEditingText) {
          deleteElement(selectedElement.id);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "d") {
        e.preventDefault();
        if (selectedElement) {
          duplicateElement(selectedElement.id);
        }
      } else if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isOpen,
    selectedElement,
    editingElementId,
    canUndo,
    canRedo,
    undo,
    redo,
    deleteElement,
    duplicateElement,
    onClose,
  ]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-0 sm:p-4">
      <div
        className="rounded-none sm:rounded-xl border-0 sm:border w-full max-w-full sm:max-w-[95vw] h-full sm:h-[90vh] flex flex-col transition-colors"
        style={{
          backgroundColor: "var(--background)",
          borderColor: "var(--border-color)",
        }}
      >
        {/* Header - compact: title, zoom only, cancel */}
        <div
          className=" px-3  sm:px-4 border-b flex flex-row items-center justify-between gap-1 min-h-0 transition-colors"
          style={{ borderColor: "var(--border-color)" }}
        >
          <h2
            className="text-base sm:text-lg font-semibold transition-colors shrink-0"
            style={{ color: "var(--text-primary)" }}
          >
            Label Editor
          </h2>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center gap-1 sm:gap-2 rounded-lg px-2 py-1.5 border transition-colors"
              style={{
                backgroundColor: "var(--card-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              <button
                onClick={() =>
                  setDisplayScale(Math.max(0.1, displayScale - 0.1))
                }
                className="p-1 rounded transition-colors min-w-[32px] min-h-[32px] flex items-center justify-center"
                style={{ color: "var(--text-primary)" }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span
                className="text-xs sm:text-sm min-w-[44px] text-center transition-colors"
                style={{ color: "var(--text-secondary)" }}
              >
                {Math.round(displayScale * 100)}%
              </span>
              <button
                onClick={() => setDisplayScale(Math.min(1, displayScale + 0.1))}
                className="p-1 rounded transition-colors min-w-[32px] min-h-[32px] flex items-center justify-center"
                style={{ color: "var(--text-primary)" }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg transition-colors touch-manipulation flex items-center justify-center"
              style={{ color: "var(--text-muted)" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--card-bg)";
                e.currentTarget.style.color = "var(--text-primary)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = "var(--text-muted)";
              }}
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
          aria-hidden
        />

        {/* Main Content Area - Canvas + Sidebar (column on mobile, row on desktop) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Canvas Area - top on mobile, left on desktop; reduced outer padding for less height */}
          <div
            className="flex-1 min-h-[160px] md:min-h-0 min-w-0 overflow-auto p-1.5 sm:p-3 flex items-center justify-center transition-colors shrink-0 md:shrink"
            style={{
              backgroundColor: "var(--card-bg)",
              WebkitOverflowScrolling: "touch",
            }}
          >
            <div
              ref={containerRef}
              className="rounded-lg inline-block relative transition-colors touch-manipulation"
              style={{
                boxShadow: "0 4px 6px rgba(0, 0, 0, 0.3)",
                backgroundColor: "var(--card-bg)",
                padding: `${Math.max(12, 50 * displayScale)}px`,
              }}
            >
              {/* Dimension Overlay SVG */}
              <svg
                className="absolute pointer-events-none"
                style={{
                  left: `0px`,
                  top: `0px`,
                  width: `${CANVAS_WIDTH * displayScale + 100 * displayScale}px`,
                  height: `${CANVAS_HEIGHT * displayScale + 100 * displayScale}px`,
                  zIndex: 2,
                }}
              >
                {/* Width dimension line */}
                <line
                  x1={50 * displayScale}
                  y1={
                    CANVAS_HEIGHT * displayScale +
                    50 * displayScale +
                    20 * displayScale
                  }
                  x2={CANVAS_WIDTH * displayScale + 50 * displayScale}
                  y2={
                    CANVAS_HEIGHT * displayScale +
                    50 * displayScale +
                    20 * displayScale
                  }
                  stroke="#4DB64F"
                  strokeWidth={2.5 * displayScale}
                />
                <path
                  d={`M ${50 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale} L ${50 * displayScale + 12 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale - 6 * displayScale} L ${50 * displayScale + 12 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale + 6 * displayScale} Z`}
                  fill="#4DB64F"
                />
                <path
                  d={`M ${CANVAS_WIDTH * displayScale + 50 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale - 12 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale - 6 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale - 12 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale + 20 * displayScale + 6 * displayScale} Z`}
                  fill="#4DB64F"
                />
                <text
                  x={(CANVAS_WIDTH * displayScale + 100 * displayScale) / 2}
                  y={
                    CANVAS_HEIGHT * displayScale +
                    50 * displayScale +
                    45 * displayScale
                  }
                  fill="#4DB64F"
                  fontSize={24 * displayScale}
                  textAnchor="middle"
                  fontFamily="Arial"
                  fontWeight="700"
                >
                  7 inch
                </text>
                {/* Height dimension line */}
                <line
                  x1={
                    CANVAS_WIDTH * displayScale +
                    50 * displayScale +
                    20 * displayScale
                  }
                  y1={50 * displayScale}
                  x2={
                    CANVAS_WIDTH * displayScale +
                    50 * displayScale +
                    20 * displayScale
                  }
                  y2={CANVAS_HEIGHT * displayScale + 50 * displayScale}
                  stroke="#4DB64F"
                  strokeWidth={2.5 * displayScale}
                />
                <path
                  d={`M ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale},${50 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale - 6 * displayScale},${50 * displayScale + 12 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale + 6 * displayScale},${50 * displayScale + 12 * displayScale} Z`}
                  fill="#4DB64F"
                />
                <path
                  d={`M ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale - 6 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale - 12 * displayScale} L ${CANVAS_WIDTH * displayScale + 50 * displayScale + 20 * displayScale + 6 * displayScale},${CANVAS_HEIGHT * displayScale + 50 * displayScale - 12 * displayScale} Z`}
                  fill="#4DB64F"
                />
                <text
                  x={
                    CANVAS_WIDTH * displayScale +
                    50 * displayScale +
                    50 * displayScale
                  }
                  y={(CANVAS_HEIGHT * displayScale + 100 * displayScale) / 2}
                  fill="#4DB64F"
                  fontSize={24 * displayScale}
                  textAnchor="middle"
                  fontFamily="Arial"
                  fontWeight="700"
                  transform={`rotate(-90 ${CANVAS_WIDTH * displayScale + 50 * displayScale + 50 * displayScale} ${(CANVAS_HEIGHT * displayScale + 100 * displayScale) / 2})`}
                >
                  2 inch
                </text>
              </svg>

              {/* Konva Stage */}
              <Stage
                ref={stageRef}
                width={CANVAS_WIDTH * displayScale}
                height={CANVAS_HEIGHT * displayScale}
                scaleX={displayScale}
                scaleY={displayScale}
                onClick={handleStageClick}
                style={{ position: "relative", zIndex: 1 }}
              >
                <Layer>
                  {/* Background rect */}
                  <Rect
                    name="background"
                    x={0}
                    y={0}
                    width={CANVAS_WIDTH}
                    height={CANVAS_HEIGHT}
                    fill={backgroundColor}
                  />

                  {/* All elements */}
                  {elements.map((el) =>
                    el.type === "image" ? (
                      <ImageNode
                        key={el.id}
                        element={el}
                        isSelected={!!el.selected}
                        onSelect={() => selectElement(el.id)}
                        onChange={(attrs) => updateElement(el.id, attrs)}
                      />
                    ) : (
                      <TextNode
                        key={el.id}
                        element={el}
                        isSelected={!!el.selected}
                        onSelect={() => selectElement(el.id)}
                        onChange={(attrs) => updateElement(el.id, attrs)}
                        onDoubleClick={() => handleTextDoubleClick(el)}
                      />
                    ),
                  )}

                  {/* Company Description - vertical or horizontal only; not draggable/resizable */}
                  <Group
                    ref={descGroupRef}
                    x={descriptionX}
                    y={descriptionY}
                    width={descriptionWidth}
                    height={descriptionHeight}
                    rotation={descriptionOrientation === "vertical" ? 90 : 0}
                    draggable={false}
                    listening
                    onClick={() => {
                      setDescriptionSelected(true);
                      selectElement(null);
                    }}
                    onTap={() => {
                      setDescriptionSelected(true);
                      selectElement(null);
                    }}
                  >
                    {/* Hit area so description is clickable even when bg is transparent */}
                    <Rect
                      x={0}
                      y={0}
                      width={descriptionWidth}
                      height={descriptionHeight}
                      fill="transparent"
                      listening
                    />
                    {descriptionBgColor &&
                      descriptionBgColor !== "transparent" &&
                      !descriptionBgColor.startsWith("rgba(0,0,0,0") && (
                        <Rect
                          x={0}
                          y={0}
                          width={descriptionWidth}
                          height={descriptionHeight}
                          fill={descriptionBgColor}
                          listening={false}
                        />
                      )}
                    <Text
                      x={COMPANY_DESC_PADDING}
                      y={COMPANY_DESC_PADDING}
                      width={Math.max(
                        0,
                        descriptionWidth - COMPANY_DESC_PADDING * 2,
                      )}
                      text={COMPANY_DESC_TEXT}
                      fontSize={COMPANY_DESC_FONT_SIZE}
                      fontFamily="Arial"
                      fill={descriptionFontColor}
                      align="center"
                      listening={false}
                      perfectDrawEnabled={false}
                      hitStrokeWidth={0}
                    />
                  </Group>
                </Layer>
              </Stage>

              {/* Inline text editor overlay */}
              {editingElementId &&
                (() => {
                  const element = elements.find(
                    (el) => el.id === editingElementId,
                  );
                  if (!element || element.type !== "text") return null;

                  return (
                    <textarea
                      ref={inlineInputRef}
                      value={editingText}
                      onChange={(e) => {
                        const newValue = e.target.value;
                        setEditingText(newValue);
                        updateElement(editingElementId, { data: newValue });
                      }}
                      onBlur={() => {
                        if (editingElementId) {
                          updateElement(editingElementId, {
                            data: editingText,
                          });
                          useLabelEditorStore.getState().saveHistory();
                        }
                        setEditingElementId(null);
                        setEditingText("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Backspace" || e.key === "Delete") {
                          e.stopPropagation();
                          return;
                        }
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          if (editingElementId) {
                            updateElement(editingElementId, {
                              data: editingText,
                            });
                            useLabelEditorStore.getState().saveHistory();
                          }
                          setEditingElementId(null);
                          setEditingText("");
                          inlineInputRef.current?.blur();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingElementId(null);
                          setEditingText("");
                          inlineInputRef.current?.blur();
                        }
                      }}
                      style={{
                        position: "absolute",
                        left: `${editingPosition.x}px`,
                        top: `${editingPosition.y}px`,
                        width: `${Math.max(editingPosition.width, 100)}px`,
                        minHeight: `${editingPosition.height}px`,
                        background: "#000000",
                        color: "#ffffff",
                        fontFamily: element.fontFamily || "Arial",
                        fontSize: `${(element.fontSize || 24) * displayScale}px`,
                        fontWeight: element.fontWeight || "normal",
                        fontStyle: element.fontStyle || "normal",
                        textAlign: element.textAlign || "left",
                        border: "2px solid #4DB64F",
                        borderRadius: "4px",
                        padding: "4px 8px",
                        outline: "none",
                        resize: "none",
                        overflow: "hidden",
                        zIndex: 1000,
                        transform:
                          element.rotation !== 0
                            ? `rotate(${element.rotation}deg)`
                            : "none",
                        transformOrigin: "top left",
                        whiteSpace: "pre-wrap",
                        wordWrap: "break-word",
                      }}
                      className="shadow-lg"
                    />
                  );
                })()}
            </div>
          </div>

          {/* Sidebar - full width below canvas on mobile, right column on desktop */}
          <div
            ref={sidebarScrollRef}
            className="w-full md:w-80 border-t md:border-t-0 md:border-l overflow-y-auto flex flex-col transition-colors min-h-0 flex-1 md:flex-initial"
            style={{
              backgroundColor: "var(--background)",
              borderColor: "var(--border-color)",
            }}
          >
            {/* Quick actions: Undo, Redo only — compact */}
            <div
              className="p-2 sm:p-3 border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <span
                className="block text-sm font-semibold mb-1.5 transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                 Actions
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={undo}
                  disabled={!canUndo()}
                  className="flex-1 min-h-[32px] px-2 py-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors text-xs font-medium touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                    color: canUndo()
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                  }}
                  onMouseEnter={(e) => {
                    if (canUndo())
                      e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--card-bg)";
                  }}
                  title="Undo"
                >
                  <Undo className="w-3.5 h-3.5 shrink-0" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={redo}
                  disabled={!canRedo()}
                  className="flex-1 min-h-[32px] px-2 py-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors text-xs font-medium touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                    color: canRedo()
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                  }}
                  onMouseEnter={(e) => {
                    if (canRedo())
                      e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--card-bg)";
                  }}
                  title="Redo"
                >
                  <Redo className="w-3.5 h-3.5 shrink-0" />
                  <span>Redo</span>
                </button>
              </div>
            </div>

            {/* Background Color — above Layers, compact */}
            <div
              className="p-2 sm:p-3 border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <label
                className="block text-sm font-semibold mb-1.5 transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                Background Color
              </label>
              <div className="flex items-center gap-2 mb-1.5">
                <div
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-md border-2 cursor-pointer shadow active:scale-95 transition-transform shrink-0 touch-manipulation"
                  style={{
                    backgroundColor,
                    borderColor: "var(--border-color)",
                  }}
                  data-color-button
                  onClick={() => {
                    setShowBgColorPicker(!showBgColorPicker);
                    setShowTextColorPicker(false);
                    setShowDescBgColorPicker(false);
                    setShowDescFontColorPicker(false);
                  }}
                />
                <div className="flex-1 min-w-0">
                  <p
                    className="text-[10px] transition-colors"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Label background
                  </p>
                  <p
                    className="text-xs font-mono truncate transition-colors"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {backgroundColor.toUpperCase()}
                  </p>
                </div>
              </div>
              {showBgColorPicker && (
                <div className="mt-2" data-color-picker>
                  <FigmaColorPicker
                    color={backgroundColor}
                    onChange={setBackgroundColor}
                  />
                </div>
              )}
            </div>

            {/* Layers — same structure as Image Properties */}
            <div
              className="border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <button
                type="button"
                onClick={() => setLayersSectionOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-3 sm:p-4 text-left hover:opacity-90 active:opacity-90 transition-[background-color,opacity] duration-200 ease-out min-h-[44px] touch-manipulation"
                style={{
                  color: "var(--text-primary)",
                  backgroundColor: layersSectionOpen
                    ? "var(--card-bg)"
                    : undefined,
                }}
              >
                <span className="text-sm font-semibold flex items-center gap-2">
                  <Layers
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  Layers
                </span>
                {layersSectionOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
                )}
              </button>
              <div
                className="overflow-hidden transition-[max-height] duration-300 ease-in-out"
                style={{ maxHeight: layersSectionOpen ? 800 : 0 }}
              >
                <div
                  className="px-3 sm:px-4 pb-3 sm:pb-4 pt-0 space-y-3 transition-colors"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleAddText}
                      className="min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center gap-1.5 text-xs font-medium touch-manipulation"
                      style={{
                        backgroundColor:
                          selectedElement?.type === "text"
                            ? "#45a049"
                            : "#4DB64F",
                        borderColor:
                          selectedElement?.type === "text"
                            ? "#3d8f42"
                            : "#45a049",
                        color: "#ffffff",
                      }}
                      title="Add text to label"
                    >
                      <Type className="w-3.5 h-3.5 shrink-0 text-white" />
                      Add Text
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center gap-1.5 text-xs font-medium touch-manipulation"
                      style={{
                        backgroundColor:
                          selectedElement?.type === "image"
                            ? "#45a049"
                            : "#4DB64F",
                        borderColor:
                          selectedElement?.type === "image"
                            ? "#3d8f42"
                            : "#45a049",
                        color: "#ffffff",
                      }}
                      title="Add image to label"
                    >
                      <ImageIcon className="w-3.5 h-3.5 shrink-0 text-white" />
                      Add Image
                    </button>
                  </div>
                  <p
                    className="text-[10px] sm:text-xs transition-colors"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Top = front. Use arrows to reorder; click to select.
                  </p>
                  {elements.length > 0 ? (
                    <>
                      <div
                        className="space-y-1 max-h-48 overflow-y-auto rounded-lg border transition-colors"
                        style={{
                          borderColor: "var(--border-color)",
                          backgroundColor: "var(--card-bg)",
                        }}
                      >
                        {[...elements].reverse().map((el, reversedIndex) => {
                          const actualIndex =
                            elements.length - 1 - reversedIndex;
                          const isFirst = actualIndex === elements.length - 1;
                          const isLast = actualIndex === 0;
                          return (
                            <div
                              key={el.id}
                              onClick={() => selectElement(el.id)}
                              className="flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer touch-manipulation min-h-[36px]"
                              style={{
                                backgroundColor: el.selected
                                  ? "rgba(77, 182, 79, 0.2)"
                                  : "transparent",
                                borderColor: el.selected
                                  ? "#4DB64F"
                                  : "transparent",
                                borderWidth: 1,
                              }}
                              onMouseEnter={(e) => {
                                if (!el.selected)
                                  e.currentTarget.style.backgroundColor =
                                    "var(--hover-bg)";
                              }}
                              onMouseLeave={(e) => {
                                if (!el.selected)
                                  e.currentTarget.style.backgroundColor =
                                    "transparent";
                              }}
                            >
                              {el.type === "text" ? (
                                <Type
                                  className="w-4 h-4 shrink-0"
                                  style={{ color: "var(--text-muted)" }}
                                />
                              ) : (
                                <ImageIcon
                                  className="w-4 h-4 shrink-0"
                                  style={{ color: "var(--text-muted)" }}
                                />
                              )}
                              <span
                                className="flex-1 min-w-0 truncate text-xs transition-colors"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {el.type === "text"
                                  ? el.data || "Text"
                                  : "Image"}
                              </span>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveLayerUp(el.id);
                                  }}
                                  disabled={isFirst}
                                  title="Bring forward"
                                  className="p-1 rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  <ChevronUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveLayerDown(el.id);
                                  }}
                                  disabled={isLast}
                                  title="Send backward"
                                  className="p-1 rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  <ChevronDown className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteElement(el.id);
                                  }}
                                  title="Delete"
                                  className="p-1 rounded transition-colors hover:opacity-80"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {selectedElement && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => bringToFront(selectedElement.id)}
                            className="flex-1 min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors touch-manipulation"
                            style={{
                              backgroundColor: "var(--card-bg)",
                              borderColor: "var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                            title="Bring to front"
                          >
                            <ArrowUpToLine className="w-3.5 h-3.5" />
                            Bring to front
                          </button>
                          <button
                            type="button"
                            onClick={() => sendToBack(selectedElement.id)}
                            className="flex-1 min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors touch-manipulation"
                            style={{
                              backgroundColor: "var(--card-bg)",
                              borderColor: "var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                            title="Send to back"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                            Send to back
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <p
                      className="text-[10px] sm:text-xs transition-colors"
                      style={{ color: "var(--text-muted)" }}
                    >
                      No layers yet. Add text or image above.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Description section – collapsible, compact */}
            <div
              className="border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <button
                type="button"
                onClick={() => setDescriptionSectionOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-2 sm:p-3 text-left hover:opacity-90 active:opacity-90 transition-[background-color,opacity] duration-200 ease-out min-h-[36px] touch-manipulation"
                style={{
                  color: "var(--text-primary)",
                  backgroundColor: descriptionSectionOpen
                    ? "var(--card-bg)"
                    : undefined,
                }}
              >
                <span className="text-sm font-semibold flex items-center gap-2">
                  <FileText
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  Description 
                </span>
                {descriptionSectionOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
                )}
              </button>
              <div
                className="overflow-hidden transition-[max-height] duration-300 ease-in-out"
                style={{ maxHeight: descriptionSectionOpen ? 600 : 0 }}
              >
                <div
                  className="px-2 sm:px-3 pb-2 sm:pb-3 pt-0 space-y-2 transition-colors"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <p
                    className="text-[10px] transition-colors"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Orientation, background and font colour for the company info
                    block.
                  </p>
                  <div>
                    <span
                      className="text-[10px] font-medium block mb-1.5 transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Orientation
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDescriptionOrientation("vertical")}
                        className="flex-1 min-h-[32px] px-2 py-1.5 rounded-md border text-xs font-medium transition-all touch-manipulation"
                        style={{
                          backgroundColor:
                            descriptionOrientation === "vertical"
                              ? "rgba(77, 182, 79, 0.2)"
                              : "var(--card-bg)",
                          borderColor:
                            descriptionOrientation === "vertical"
                              ? "#4DB64F"
                              : "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      >
                        Vertical
                      </button>
                      <button
                        type="button"
                        onClick={() => setDescriptionOrientation("horizontal")}
                        className="flex-1 min-h-[32px] px-2 py-1.5 rounded-md border text-xs font-medium transition-all touch-manipulation"
                        style={{
                          backgroundColor:
                            descriptionOrientation === "horizontal"
                              ? "rgba(77, 182, 79, 0.2)"
                              : "var(--card-bg)",
                          borderColor:
                            descriptionOrientation === "horizontal"
                              ? "#4DB64F"
                              : "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      >
                        Horizontal
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span
                      className="text-[10px] font-medium block transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Background
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div
                        className="w-9 h-9 rounded-md border-2 cursor-pointer shrink-0 active:scale-95 transition-transform touch-manipulation min-w-[36px] min-h-[36px]"
                        style={{
                          backgroundColor:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "transparent"
                              : descriptionBgColor,
                          borderColor: "var(--border-color)",
                          backgroundImage:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%)"
                              : undefined,
                          backgroundSize:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "8px 8px"
                              : undefined,
                          backgroundPosition:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "0 0, 4px 4px"
                              : undefined,
                        }}
                        data-color-button
                        onClick={() => {
                          setShowDescBgColorPicker(!showDescBgColorPicker);
                          setShowDescFontColorPicker(false);
                          setShowBgColorPicker(false);
                          setShowTextColorPicker(false);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setDescriptionBgColor("transparent")}
                        className="min-h-[32px] px-2 py-1.5 rounded-md border text-xs font-medium transition-colors touch-manipulation"
                        style={{
                          backgroundColor:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "rgba(77, 182, 79, 0.2)"
                              : "var(--card-bg)",
                          borderColor:
                            descriptionBgColor === "transparent" ||
                            descriptionBgColor.startsWith("rgba(0,0,0,0")
                              ? "#4DB64F"
                              : "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      >
                        Transparent
                      </button>
                      <span
                        className="text-[10px] font-mono truncate transition-colors min-w-0"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {descriptionBgColor === "transparent" ||
                        descriptionBgColor.startsWith("rgba(0,0,0,0")
                          ? "Transparent"
                          : descriptionBgColor.toUpperCase()}
                      </span>
                    </div>
                    {showDescBgColorPicker && (
                      <div className="pt-1" data-color-picker>
                        <FigmaColorPicker
                          color={descriptionBgColor}
                          onChange={setDescriptionBgColor}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <span
                      className="text-[10px] font-medium block transition-colors"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Font colour
                    </span>
                    <div className="flex items-center gap-2">
                      <div
                        className="w-9 h-9 rounded-md border-2 cursor-pointer shrink-0 active:scale-95 transition-transform touch-manipulation min-w-[36px] min-h-[36px]"
                        style={{
                          backgroundColor: descriptionFontColor,
                          borderColor: "var(--border-color)",
                        }}
                        data-color-button
                        onClick={() => {
                          setShowDescFontColorPicker(!showDescFontColorPicker);
                          setShowDescBgColorPicker(false);
                          setShowBgColorPicker(false);
                          setShowTextColorPicker(false);
                        }}
                      />
                      <span
                        className="text-[10px] font-mono transition-colors"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {descriptionFontColor.toUpperCase()}
                      </span>
                    </div>
                    {showDescFontColorPicker && (
                      <div className="pt-1" data-color-picker>
                        <FigmaColorPicker
                          color={descriptionFontColor}
                          onChange={setDescriptionFontColor}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Image Properties — collapsible, always visible, open by default */}
            <div
              className="border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <button
                type="button"
                onClick={() => setImageSectionOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-3 sm:p-4 text-left hover:opacity-90 active:opacity-90 transition-[background-color,opacity] duration-200 ease-out min-h-[44px] touch-manipulation"
                style={{
                  color: "var(--text-primary)",
                  backgroundColor: imageSectionOpen
                    ? "var(--card-bg)"
                    : undefined,
                }}
              >
                <span className="text-sm font-semibold flex items-center gap-2">
                  <ImageIcon
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  Image 
                </span>
                {imageSectionOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
                )}
              </button>
              <div
                className="overflow-hidden transition-[max-height] duration-300 ease-in-out"
                style={{ maxHeight: imageSectionOpen ? 500 : 0 }}
              >
                <div
                  className="px-3 sm:px-4 pb-3 sm:pb-4 pt-0 space-y-3 transition-colors"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  {!selectedElement || selectedElement.type !== "image" ? (
                    <div
                      className="rounded-lg p-3 border transition-colors"
                      style={{
                        backgroundColor: "var(--card-bg)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      <p
                        className="text-xs mb-2 transition-colors"
                        style={{ color: "var(--text-muted)" }}
                      >
                        No Image Selected
                      </p>
                      <p
                        className="text-xs transition-colors"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Click "Add Image" in Layers or select an image on the
                        canvas to edit its properties.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => duplicateElement(selectedElement.id)}
                          className="flex-1 min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors touch-manipulation"
                          style={{
                            backgroundColor: "var(--card-bg)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                          title="Duplicate image"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteElement(selectedElement.id)}
                          className="min-h-[36px] px-2 py-1.5 rounded-lg border-2 flex items-center justify-center transition-colors touch-manipulation"
                          style={{
                            backgroundColor: "var(--card-bg)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-muted)",
                          }}
                          title="Delete image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {/* Position & Size — at bottom of Image Properties */}
                      <div
                        className="pt-2 border-t"
                        style={{ borderColor: "var(--border-color)" }}
                      >
                        <label
                          className="block text-xs sm:text-sm font-semibold mb-2 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Position & Size
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <NumericInput
                            label="X"
                            value={Math.round(selectedElement.x)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, { x: value })
                            }
                            className="text-sm"
                          />
                          <NumericInput
                            label="Y"
                            value={Math.round(selectedElement.y)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, { y: value })
                            }
                            className="text-sm"
                          />
                          <NumericInput
                            label="Width"
                            value={Math.round(selectedElement.width)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, {
                                width: value,
                              })
                            }
                            min={10}
                            className="text-sm"
                          />
                          <NumericInput
                            label="Height"
                            value={Math.round(selectedElement.height)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, {
                                height: value,
                              })
                            }
                            min={10}
                            className="text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Text — collapsible, always visible, open by default */}
            <div
              className="border-b transition-colors"
              style={{ borderColor: "var(--border-color)" }}
            >
              <button
                type="button"
                onClick={() => setTextSectionOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-3 sm:p-4 text-left hover:opacity-90 active:opacity-90 transition-[background-color,opacity] duration-200 ease-out min-h-[44px] touch-manipulation"
                style={{
                  color: "var(--text-primary)",
                  backgroundColor: textSectionOpen
                    ? "var(--card-bg)"
                    : undefined,
                }}
              >
                <span className="text-sm font-semibold flex items-center gap-2">
                  <Type
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  Text
                </span>
                {textSectionOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
                )}
              </button>
              <div
                className="overflow-hidden transition-[max-height] duration-300 ease-in-out"
                style={{ maxHeight: textSectionOpen ? 1200 : 0 }}
              >
                <div
                  ref={textEditSectionRef}
                  className="px-2 sm:px-3 pb-2 sm:pb-3 pt-0 transition-colors"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  {!selectedElement || selectedElement.type !== "text" ? (
                    <div
                      className="rounded-lg p-3 border transition-colors"
                      style={{
                        backgroundColor: "var(--card-bg)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      <p
                        className="text-xs mb-2 transition-colors"
                        style={{ color: "var(--text-muted)" }}
                      >
                        No Text Selected
                      </p>
                      <p
                        className="text-xs transition-colors"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Click "Add Text" in Layers or select a text element on
                        the canvas to edit.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {/* Text Color */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Text Color
                        </label>
                        <div className="flex items-center gap-2 mb-1.5">
                          <div
                            className="w-9 h-9 sm:w-10 sm:h-10 rounded-md border-2 cursor-pointer shadow active:scale-95 transition-transform shrink-0 touch-manipulation"
                            style={{
                              backgroundColor:
                                selectedElement.color || "#000000",
                              borderColor: "var(--border-color)",
                            }}
                            data-color-button
                            onClick={() => {
                              setShowTextColorPicker(!showTextColorPicker);
                              setShowBgColorPicker(false);
                              setShowDescBgColorPicker(false);
                              setShowDescFontColorPicker(false);
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <p
                              className="text-[10px] sm:text-xs font-mono truncate transition-colors"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {(
                                selectedElement.color || "#000000"
                              ).toUpperCase()}
                            </p>
                          </div>
                        </div>
                        {showTextColorPicker && (
                          <div className="mt-1.5" data-color-picker>
                            <FigmaColorPicker
                              color={selectedElement.color || "#000000"}
                              onChange={(color) =>
                                updateElement(selectedElement.id, { color })
                              }
                            />
                          </div>
                        )}
                      </div>

                      {/* Edit Text / Add New Text */}
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => handleTextDoubleClick(selectedElement)}
                          className="flex-1 px-2 py-1.5 bg-[#4DB64F] hover:bg-[#45a049] border border-[#4DB64F] rounded-md text-white flex items-center justify-center gap-1.5 transition-colors text-xs font-medium"
                        >
                          <Type className="w-3.5 h-3.5" />
                          Edit Text
                        </button>
                        <button
                          onClick={handleAddText}
                          className="flex-1 px-2 py-1.5 border rounded-md flex items-center justify-center gap-1.5 transition-colors text-xs font-medium"
                          style={{
                            backgroundColor: "var(--card-bg)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                        >
                          <Type className="w-3.5 h-3.5" />
                          Add New Text
                        </button>
                      </div>

                      {/* Text Content */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Text Content
                        </label>
                        <textarea
                          data-text-edit
                          value={selectedElement.data ?? ""}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              data: e.target.value,
                            })
                          }
                          onBlur={() =>
                            useLabelEditorStore.getState().saveHistory()
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Backspace" || e.key === "Delete")
                              e.stopPropagation();
                          }}
                          className="w-full px-2 py-1.5 border rounded-md focus:outline-none focus:border-[#4DB64F] text-xs transition-colors"
                          style={{
                            backgroundColor: "var(--input-bg)",
                            borderColor: "var(--input-border)",
                            color: "var(--text-primary)",
                          }}
                          rows={2}
                          placeholder="Enter your text here..."
                        />
                      </div>

                      {/* Font Size */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Font Size: {selectedElement.fontSize || 24}px
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={8}
                            max={200}
                            value={selectedElement.fontSize || 24}
                            onChange={(e) =>
                              updateElement(selectedElement.id, {
                                fontSize: parseInt(e.target.value) || 24,
                              })
                            }
                            className="flex-1 h-2.5 rounded-full cursor-pointer appearance-none accent-[#4DB64F]"
                            style={{
                              backgroundColor: "var(--border-color)",
                              border: "1px solid var(--text-muted)",
                            }}
                          />
                          <NumericInput
                            value={selectedElement.fontSize || 24}
                            onChange={(v) =>
                              updateElement(selectedElement.id, { fontSize: v })
                            }
                            min={8}
                            max={200}
                            className="w-14 text-xs"
                          />
                        </div>
                      </div>

                      {/* Font Style: Bold, Italic, Underline */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Font Style
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            onClick={() =>
                              updateElement(selectedElement.id, {
                                fontWeight:
                                  selectedElement.fontWeight === "bold"
                                    ? "normal"
                                    : "bold",
                              })
                            }
                            className="px-2 py-1.5 rounded-md border transition-colors text-xs font-medium"
                            style={{
                              backgroundColor:
                                selectedElement.fontWeight === "bold"
                                  ? "rgba(77, 182, 79, 0.2)"
                                  : "var(--card-bg)",
                              borderColor:
                                selectedElement.fontWeight === "bold"
                                  ? "#4DB64F"
                                  : "var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                          >
                            Bold
                          </button>
                          <button
                            onClick={() =>
                              updateElement(selectedElement.id, {
                                fontStyle:
                                  selectedElement.fontStyle === "italic"
                                    ? "normal"
                                    : "italic",
                              })
                            }
                            className="px-2 py-1.5 rounded-md border transition-colors text-xs font-medium"
                            style={{
                              backgroundColor:
                                selectedElement.fontStyle === "italic"
                                  ? "rgba(77, 182, 79, 0.2)"
                                  : "var(--card-bg)",
                              borderColor:
                                selectedElement.fontStyle === "italic"
                                  ? "#4DB64F"
                                  : "var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                          >
                            Italic
                          </button>
                          <button
                            onClick={() =>
                              updateElement(selectedElement.id, {
                                textDecoration:
                                  selectedElement.textDecoration === "underline"
                                    ? "none"
                                    : "underline",
                              })
                            }
                            className="px-2 py-1.5 rounded-md border transition-colors text-xs font-medium"
                            style={{
                              backgroundColor:
                                selectedElement.textDecoration === "underline"
                                  ? "rgba(77, 182, 79, 0.2)"
                                  : "var(--card-bg)",
                              borderColor:
                                selectedElement.textDecoration === "underline"
                                  ? "#4DB64F"
                                  : "var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                          >
                            Underline
                          </button>
                        </div>
                      </div>

                      {/* Font Family */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Font Family
                        </label>
                        <select
                          value={selectedElement.fontFamily || "Arial"}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fontFamily: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1.5 border rounded-md focus:outline-none focus:border-[#4DB64F] text-xs font-medium appearance-none cursor-pointer transition-colors"
                          style={{
                            fontFamily: selectedElement.fontFamily || "Arial",
                            backgroundColor: "var(--input-bg)",
                            borderColor: "var(--input-border)",
                            color: "var(--text-primary)",
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='${theme === "light" ? "%23111827" : "%23ffffff"}' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                            backgroundRepeat: "no-repeat",
                            backgroundPosition: "right 12px center",
                            paddingRight: "36px",
                          }}
                        >
                          {[
                            "Arial",
                            "Helvetica",
                            "Times New Roman",
                            "Courier New",
                            "Verdana",
                            "Georgia",
                            "Palatino",
                            "Garamond",
                            "Comic Sans MS",
                            "Impact",
                            "Roboto",
                            "Open Sans",
                            "Montserrat",
                            "Lato",
                            "Poppins",
                            "Inter",
                            "Playfair Display",
                            "Raleway",
                            "Oswald",
                            "Source Sans Pro",
                          ].map((f) => (
                            <option
                              key={f}
                              value={f}
                              style={{
                                fontFamily: f,
                                backgroundColor: "#1E1E1E",
                                color: "#ffffff",
                              }}
                            >
                              {f}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Text Align */}
                      <div>
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Text Align
                        </label>
                        <select
                          value={selectedElement.textAlign || "left"}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              textAlign: e.target.value as
                                | "left"
                                | "center"
                                | "right",
                            })
                          }
                          className="w-full px-2 py-1.5 border rounded-md focus:outline-none focus:border-[#4DB64F] text-xs font-medium appearance-none cursor-pointer transition-colors"
                          style={{
                            backgroundColor: "var(--input-bg)",
                            borderColor: "var(--input-border)",
                            color: "var(--text-primary)",
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='${theme === "light" ? "%23111827" : "%23ffffff"}' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                            backgroundRepeat: "no-repeat",
                            backgroundPosition: "right 12px center",
                            paddingRight: "36px",
                          }}
                        >
                          <option
                            value="left"
                            style={{
                              backgroundColor: "#1E1E1E",
                              color: "#ffffff",
                            }}
                          >
                            Left
                          </option>
                          <option
                            value="center"
                            style={{
                              backgroundColor: "#1E1E1E",
                              color: "#ffffff",
                            }}
                          >
                            Center
                          </option>
                          <option
                            value="right"
                            style={{
                              backgroundColor: "#1E1E1E",
                              color: "#ffffff",
                            }}
                          >
                            Right
                          </option>
                        </select>
                      </div>

                      {/* Letter Spacing */}
                      <NumericInput
                        label="Letter Spacing"
                        value={selectedElement.letterSpacing || 0}
                        onChange={(value) =>
                          updateElement(selectedElement.id, {
                            letterSpacing: value,
                          })
                        }
                        min={-10}
                        max={20}
                        step={0.1}
                        className="text-xs"
                      />

                      {/* Position & Size for text */}
                      <div
                        className="pt-1.5 border-t"
                        style={{ borderColor: "var(--border-color)" }}
                      >
                        <label
                          className="block text-xs font-semibold mb-1.5 transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          Position & Size
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <NumericInput
                            label="X"
                            value={Math.round(selectedElement.x)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, { x: value })
                            }
                            className="text-xs"
                          />
                          <NumericInput
                            label="Y"
                            value={Math.round(selectedElement.y)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, { y: value })
                            }
                            className="text-xs"
                          />
                          <NumericInput
                            label="Width"
                            value={Math.round(selectedElement.width)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, {
                                width: value,
                              })
                            }
                            min={10}
                            className="text-xs"
                          />
                          <NumericInput
                            label="Height"
                            value={Math.round(selectedElement.height)}
                            onChange={(value) =>
                              updateElement(selectedElement.id, {
                                height: value,
                              })
                            }
                            min={10}
                            className="text-xs"
                          />
                        </div>
                      </div>

                      {/* Text actions: Duplicate, Delete */}
                      <div
                        className="flex gap-1.5 pt-1.5 border-t"
                        style={{ borderColor: "var(--border-color)" }}
                      >
                        <button
                          type="button"
                          onClick={() => duplicateElement(selectedElement.id)}
                          className="flex-1 min-h-[32px] px-2 py-1.5 rounded-md border flex items-center justify-center gap-1.5 text-xs font-medium transition-colors touch-manipulation"
                          style={{
                            backgroundColor: "var(--card-bg)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                          title="Duplicate text"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteElement(selectedElement.id)}
                          className="min-h-[32px] px-2 py-1.5 rounded-md border flex items-center justify-center transition-colors touch-manipulation"
                          style={{
                            backgroundColor: "var(--card-bg)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-muted)",
                          }}
                          title="Delete text"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Info when no element selected */}
            {!selectedElement && (
              <div className="p-4 text-sm text-gray-400 space-y-2">
                <p
                  className="font-semibold mb-2 transition-colors"
                  style={{ color: "var(--text-primary)" }}
                >
                  No Element Selected
                </p>
                <p>
                  Click on a text or image element on the canvas to select it
                  and edit its properties.
                </p>
                <p className="text-xs text-gray-500 mt-2">
                  Tip: Click "Add Text" to create a new text element, then click
                  on it to select.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer with Actions - compact */}
        <div
          className="py-2 px-3 sm:py-2.5 sm:px-4 border-t flex flex-col gap-0.5 rounded-2xl transition-colors"
          style={{
            backgroundColor: "var(--background)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm transition-colors"
              style={{ color: "var(--text-muted)" }}
            >
              <span
                className="font-medium transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                Canvas: {CANVAS_WIDTH} × {CANVAS_HEIGHT}px
              </span>
              <span
                className="transition-colors"
                style={{ color: "var(--border-color)" }}
              >
                •
              </span>
              <span>
                Elements:{" "}
                <span
                  className="font-medium transition-colors"
                  style={{ color: "var(--text-primary)" }}
                >
                  {elements.length}
                </span>
              </span>
              {selectedElement && (
                <>
                  <span
                    className="transition-colors"
                    style={{ color: "var(--border-color)" }}
                  >
                    •
                  </span>
                  <span className="text-[#4DB64F] font-medium transition-colors">
                    Selected: {selectedElement.type}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center justify-end sm:justify-start">
              <button
                onClick={handleExportAndClose}
                className="w-full sm:w-auto min-h-[44px] px-5 sm:px-6 py-2.5 bg-[#4DB64F] hover:bg-[#45a049] active:opacity-90 rounded-lg text-white transition-colors font-medium text-sm touch-manipulation"
              >
                Save & Close
              </button>
            </div>
          </div>
          <p
            className="text-[11px] sm:text-xs transition-colors mt-0"
            style={{ color: "var(--text-muted)" }}
          >
            Tip: Design your label here, or create it in{" "}
            <a
              href="https://www.canva.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-1 hover:opacity-90"
              style={{ color: "#4DB64F" }}
            >
              Canva
            </a>{" "}
            (or another tool) and import your file via Add Image.
          </p>
        </div>
      </div>
    </div>
  );
}
