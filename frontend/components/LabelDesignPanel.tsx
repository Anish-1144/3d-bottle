"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  startTransition,
} from "react";
import {
  useLabelEditorStore,
  drawElementOnCanvas,
} from "@/store/useLabelEditorStore";
import FigmaColorPicker from "@/components/ui/FigmaColorPicker";
import LabelEditorModal from "@/components/LabelEditorModal";
import LabelElementInspector from "@/components/LabelElementInspector";
import CapColorSelector from "@/components/ui/CapColorSelector";
import { Type, Image as ImageIcon, Edit3 } from "lucide-react";
import {
  hexToCapColor,
  getCapColorPrice,
  getCapColorOptions,
  type CapColor,
} from "@/lib/pricing";
import { useCartStore } from "@/lib/store";

interface LabelDesignPanelProps {
  capColor: string;
  setCapColor: (color: string) => void;
  setLabelTexture: (texture: string | null) => void;
  showColorPicker: string | null;
  setShowColorPicker: (picker: string | null) => void;
  onClearUploadedImage?: () => void;
  /** Compact layout for mobile */
  mobile?: boolean;
}

export default function LabelDesignPanel({
  capColor,
  setCapColor,
  setLabelTexture,
  showColorPicker,
  setShowColorPicker,
  onClearUploadedImage,
  mobile = false,
}: LabelDesignPanelProps) {
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const orderNotes = useCartStore((s) => s.orderNotes);
  const setOrderNotes = useCartStore((s) => s.setOrderNotes);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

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
    canvasWidth,
    canvasHeight,
    setBackgroundColor,
    addElement,
    deleteElement,
    selectElement,
    duplicateElement,
    bringToFront,
    sendToBack,
    flipHorizontal,
    flipVertical,
    undo,
    redo,
    canUndo,
    canRedo,
    exportCanvas,
  } = useLabelEditorStore();

  const selectedElement = elements.find((el) => el.selected);

  // Single object for description layout so useEffect dependency array size stays stable (avoids "dependency array changed size" error)
  const descriptionLayout = useMemo(
    () => ({
      x: descriptionX,
      y: descriptionY,
      width: descriptionWidth,
      height: descriptionHeight,
    }),
    [descriptionX, descriptionY, descriptionWidth, descriptionHeight],
  );

  // Handle cap color change with proper callback to avoid render conflicts
  const handleCapColorChange = useCallback(
    (color: string) => {
      // Use startTransition to defer state update and avoid render conflicts
      startTransition(() => {
        setCapColor(color);
      });
    },
    [setCapColor],
  );

  // Render preview canvas
  useEffect(() => {
    const renderPreview = () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Calculate preview size maintaining aspect ratio
      // Use a reasonable max width that fits well in the panel
      const maxPreviewWidth = 400;
      const aspectRatio = canvasWidth / canvasHeight;
      const parentWidth = canvas.parentElement?.clientWidth;
      const previewWidth = Math.min(
        maxPreviewWidth,
        parentWidth ? parentWidth - 32 : maxPreviewWidth,
      );
      const previewHeight = previewWidth / aspectRatio;

      // Set canvas dimensions with high DPI support
      const dpr = window.devicePixelRatio || 1;
      canvas.width = previewWidth * dpr;
      canvas.height = previewHeight * dpr;
      canvas.style.width = `${previewWidth}px`;
      canvas.style.height = `${previewHeight}px`;
      ctx.scale(dpr, dpr);

      const scale = previewWidth / canvasWidth;

      // Clear canvas
      ctx.clearRect(0, 0, previewWidth, previewHeight);

      // Draw background
      ctx.fillStyle = backgroundColor || "#ffffff";
      ctx.fillRect(0, 0, previewWidth, previewHeight);

      // Draw grid pattern if transparent
      if (
        backgroundColor === "transparent" ||
        (backgroundColor && backgroundColor.includes("rgba"))
      ) {
        const gridSize = 10;
        ctx.fillStyle = "#f0f0f0";
        for (let x = 0; x < previewWidth; x += gridSize * 2) {
          for (let y = 0; y < previewHeight; y += gridSize * 2) {
            ctx.fillRect(x, y, gridSize, gridSize);
            ctx.fillRect(x + gridSize, y + gridSize, gridSize, gridSize);
          }
        }
      }

      // Draw all elements - use the same rendering function as export to ensure exact match
      const drawElements = () => {
        elements.forEach((element) => {
          // Scale all element properties to match preview size
          const scaledElement = {
            ...element,
            x: element.x * scale,
            y: element.y * scale,
            width: element.width * scale,
            height: element.height * scale,
            // Scale font size for text elements to maintain proportions
            fontSize:
              element.type === "text"
                ? (element.fontSize || 24) * scale
                : element.fontSize,
            // Scale letter spacing for text elements
            letterSpacing:
              element.type === "text"
                ? (element.letterSpacing || 0) * scale
                : element.letterSpacing,
            // Rotation is already 0 (disabled), but keep it for consistency
            rotation: 0,
          };

          if (element.type === "image") {
            // Use cached image or load it
            let img = imageCacheRef.current.get(element.data);
            if (!img) {
              const newImg = new Image();
              newImg.onload = () => {
                imageCacheRef.current.set(element.data, newImg);
                renderPreview(); // Re-render when image loads
              };
              newImg.src = element.data;
              imageCacheRef.current.set(element.data, newImg);
              img = newImg;
            }

            // Draw if loaded - use drawElementOnCanvas for consistency with export
            if (img && img.complete && img.naturalWidth > 0) {
              drawElementOnCanvas(
                ctx,
                scaledElement,
                previewWidth,
                previewHeight,
                img,
              );
            }
          } else {
            // Use the same drawElementOnCanvas function for text to ensure exact match
            drawElementOnCanvas(
              ctx,
              scaledElement,
              previewWidth,
              previewHeight,
            );
          }
        });
      };

      drawElements();

      // Draw company description in preview (use store position/size, scaled)
      const drawCompanyDescription = () => {
        const COMPANY_DESC_TEXT = `Bottled with Superior Quality High pH Alkaline Water
Bottled by/ Embouteillee par:
Emerald Water  Inc , Regina, Sk
www.emeraldwater.ca 306-791-2291`;
        const COMPANY_DESC_FONT_SIZE = 20 * scale;
        const COMPANY_DESC_PADDING = 25 * scale;
        const dx = descriptionLayout.x * scale;
        const dy = descriptionLayout.y * scale;
        const dw = descriptionLayout.width * scale;
        const dh = descriptionLayout.height * scale;
        const isVertical = descriptionOrientation === "vertical";

        ctx.save();
        ctx.translate(dx, dy);
        if (isVertical) ctx.rotate(Math.PI / 2);

        const isTransparent =
          !descriptionBgColor ||
          descriptionBgColor === "transparent" ||
          descriptionBgColor.startsWith("rgba(0,0,0,0");
        if (!isTransparent) {
          ctx.fillStyle = descriptionBgColor || backgroundColor;
          ctx.fillRect(0, 0, dw, dh);
        }

        ctx.fillStyle = descriptionFontColor || "#000000";
        ctx.font = `${COMPANY_DESC_FONT_SIZE}px Arial`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const lines = COMPANY_DESC_TEXT.split("\n");
        const lineHeight = COMPANY_DESC_FONT_SIZE * 1.2;
        const centerX = dw / 2;
        lines.forEach((line, index) => {
          ctx.fillText(
            line,
            centerX,
            COMPANY_DESC_PADDING + index * lineHeight,
          );
        });
        ctx.restore();
      };

      drawCompanyDescription();
    };

    // Initial render
    renderPreview();

    // Add resize observer to handle container size changes
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    const resizeObserver = new ResizeObserver(() => {
      renderPreview();
    });

    const container = canvas.parentElement;
    if (container) {
      resizeObserver.observe(container);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [
    elements,
    backgroundColor,
    descriptionBgColor,
    descriptionFontColor,
    descriptionOrientation,
    descriptionLayout,
    canvasWidth,
    canvasHeight,
  ]);

  // Handle image upload
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const imageData = event.target?.result as string;
        const img = new Image();
        img.onload = () => {
          // Auto-scale to fit canvas (max 80% of canvas size)
          const maxWidth = 2000 * 0.8;
          const maxHeight = 544 * 0.8;
          let width = img.width;
          let height = img.height;

          if (width > maxWidth || height > maxHeight) {
            const scale = Math.min(maxWidth / width, maxHeight / height);
            width = width * scale;
            height = height * scale;
          }

          // Clear uploaded image when user starts designing
          if (onClearUploadedImage) {
            onClearUploadedImage();
          }

          addElement({
            type: "image",
            x: (2000 - width) / 2,
            y: (544 - height) / 2,
            width,
            height,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            data: imageData,
          });
        };
        img.src = imageData;
      };
      reader.readAsDataURL(file);
    }
  };

  // Handle add text
  const handleAddText = () => {
    // Clear uploaded image when user starts designing
    if (onClearUploadedImage) {
      onClearUploadedImage();
    }
    addElement({
      type: "text",
      x: 2000 / 2 - 100,
      y: 544 / 2 - 12,
      width: 200,
      height: 24,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      data: "New Text",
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

  // Handle apply design to bottle
  const handleApplyDesign = async () => {
    try {
      const base64Image = await exportCanvas();
      if (base64Image) {
        setLabelTexture(base64Image);
        // Force a small delay to ensure texture updates
        setTimeout(() => {
          // Trigger a re-render by updating the store
          useLabelEditorStore.setState({});
        }, 50);
      }
    } catch (error) {
      console.error("Error applying design:", error);
      alert("Error applying design. Please try again.");
    }
  };

  const sectionCls = mobile ? "px-3 border-b" : "px-4 py-2 border-b";
  const headingCls = mobile
    ? "text-xs font-semibold mb-2"
    : "text-sm font-semibold mb-3";
  const previewMinH = mobile ? "60px" : "100px";
  const previewPad = mobile ? "12px" : "20px";

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Cap Color Section */}
      <div
        className={`${sectionCls} transition-colors`}
        style={{ borderColor: "var(--border-color)" }}
      >
        <CapColorSelector
          selectedColor={capColor}
          onColorChange={handleCapColorChange}
        />
      </div>

      {/* Canvas Preview - hidden on mobile; apply design is done via Save & Close in Label Editor */}
      {!mobile && (
        <div
          className={`${sectionCls} transition-colors`}
          style={{ borderColor: "var(--border-color)" }}
        >
          <h3
            className={`${headingCls} transition-colors`}
            style={{ color: "var(--text-secondary)" }}
          >
            Preview
          </h3>
          <div
            className="w-full border rounded-lg overflow-hidden flex items-center justify-center transition-colors relative"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              minHeight: previewMinH,
              padding: previewPad,
            }}
          >
            <canvas
              ref={previewCanvasRef}
              style={{
                display: "block",
                maxWidth: "100%",
                height: "auto",
                position: "relative",
                zIndex: 1,
                backgroundColor: "transparent",
              }}
            />
          </div>
          <button
            onClick={() => setIsEditorOpen(true)}
            className={`w-full mt-3 bg-[#4DB64F] hover:bg-[#45a049] rounded-lg text-white font-medium transition-colors flex items-center justify-center gap-2 px-4 py-3`}
          >
            <Edit3 className="w-5 h-5" />
            Open Label Editor
          </button>
        </div>
      )}
      {/* Mobile: compact "Edit Label" to open editor; applying design is done via Save & Close in modal */}
      {mobile && (
        <div
          className={`${sectionCls} transition-colors`}
          style={{ borderColor: "var(--border-color)" }}
        >
          <button
            onClick={() => setIsEditorOpen(true)}
            className="w-full py-2.5 rounded-lg border-2 font-medium text-sm transition-colors flex items-center justify-center gap-2 touch-manipulation bg-[#4DB64F] hover:bg-[#45a049] text-white border-[#4DB64F]"
          >
            <Edit3 className="w-4 h-4" />
            Edit Label
          </button>
        </div>
      )}
      <div className="mt-3">
        <label
          htmlFor="order-notes-design"
          className="block text-xs font-medium mb-1.5 transition-colors"
          style={{ color: "var(--text-secondary)" }}
        >
          Order notes (optional)
        </label>
        <textarea
          id="order-notes-design"
          value={orderNotes}
          onChange={(e) => setOrderNotes(e.target.value)}
          placeholder="Add any notes about your label or order for our team..."
          rows={3}
          className={`w-full px-3 py-2 rounded-lg border text-sm transition-colors resize-y min-h-[72px] ${mobile ? "text-xs" : ""}`}
          style={{
            backgroundColor: "var(--input-bg)",
            borderColor: "var(--border-color)",
            color: "var(--text-primary)",
          }}
        />
      </div>

      {/* Quick Actions */}
      <div
        className={`${sectionCls} transition-colors`}
        style={{ borderColor: "var(--border-color)" }}
      >
        <h3
          className={`${headingCls} transition-colors`}
          style={{ color: "var(--text-secondary)" }}
        >
          Quick Actions
        </h3>
        <div
          className={
            mobile ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-2"
          }
        >
          <button
            onClick={handleAddText}
            className={`border rounded-lg flex items-center justify-center gap-2 transition-colors ${mobile ? "px-3 py-2" : "px-4 py-3"}`}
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
            <Type className={mobile ? "w-3.5 h-3.5" : "w-4 h-4"} />
            <span className={mobile ? "text-xs" : "text-sm"}>Add Text</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`border rounded-lg flex items-center justify-center gap-2 transition-colors ${mobile ? "px-3 py-2" : "px-4 py-3"}`}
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
            <ImageIcon className={mobile ? "w-3.5 h-3.5" : "w-4 h-4"} />
            <span className={mobile ? "text-xs" : "text-sm"}>Add Image</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />
      </div>

      {/* Elements List */}
      {elements.length > 0 && (
        <div
          className={`${sectionCls} transition-colors`}
          style={{ borderColor: "var(--border-color)" }}
        >
          <h3
            className={`${headingCls} transition-colors`}
            style={{ color: "var(--text-secondary)" }}
          >
            Elements ({elements.length})
          </h3>
          <div
            className={`space-y-2 overflow-y-auto ${mobile ? "max-h-32" : "max-h-48"}`}
          >
            {elements.map((element, index) => (
              <div
                key={element.id}
                onClick={() => selectElement(element.id)}
                className="p-2 rounded-lg border cursor-pointer transition-colors"
                style={{
                  backgroundColor: element.selected
                    ? "rgba(77, 182, 79, 0.2)"
                    : "var(--card-bg)",
                  borderColor: element.selected
                    ? "#4DB64F"
                    : "var(--border-color)",
                }}
                onMouseEnter={(e) => {
                  if (!element.selected) {
                    e.currentTarget.style.backgroundColor = "var(--hover-bg)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!element.selected) {
                    e.currentTarget.style.backgroundColor = "var(--card-bg)";
                  }
                }}
              >
                <div className="flex items-center gap-2">
                  {element.type === "text" ? (
                    <Type
                      className="w-4 h-4 transition-colors"
                      style={{ color: "var(--text-muted)" }}
                    />
                  ) : (
                    <ImageIcon
                      className="w-4 h-4 transition-colors"
                      style={{ color: "var(--text-muted)" }}
                    />
                  )}
                  <span
                    className="text-sm transition-colors"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {element.type === "text"
                      ? `Text: "${element.data.substring(0, 20)}${element.data.length > 20 ? "..." : ""}"`
                      : "Image"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Element Inspector */}
      {selectedElement && (
        <div
          className={`${sectionCls} transition-colors`}
          style={{ borderColor: "var(--border-color)" }}
        >
          <LabelElementInspector element={selectedElement} />
        </div>
      )}

      {/* Modal */}
      <LabelEditorModal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        onExport={(base64Image) => {
          setLabelTexture(base64Image);
          setIsEditorOpen(false);
        }}
      />
    </div>
  );
}
