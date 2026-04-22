import { create } from "zustand";

export interface LabelElement {
  id: string;
  type: "image" | "text";
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  data: string;
  selected: boolean;
  // Text-only properties
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  textAlign?: "left" | "center" | "right";
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline";
  letterSpacing?: number;
}

export type DescriptionOrientation = "vertical" | "horizontal";

interface HistorySnapshot {
  backgroundColor: string;
  descriptionBgColor: string;
  descriptionFontColor: string;
  descriptionOrientation: DescriptionOrientation;
  descriptionX: number;
  descriptionY: number;
  descriptionWidth: number;
  descriptionHeight: number;
  elements: LabelElement[];
}

interface LabelEditorState {
  backgroundColor: string;
  descriptionBgColor: string;
  descriptionFontColor: string;
  descriptionOrientation: DescriptionOrientation;
  descriptionX: number;
  descriptionY: number;
  descriptionWidth: number;
  descriptionHeight: number;
  elements: LabelElement[];
  history: HistorySnapshot[];
  historyIndex: number;
  maxHistorySize: number;
  canvasWidth: number;
  canvasHeight: number;

  // Actions
  setBackgroundColor: (color: string) => void;
  setDescriptionBgColor: (color: string) => void;
  setDescriptionFontColor: (color: string) => void;
  setDescriptionOrientation: (orientation: DescriptionOrientation) => void;
  setDescriptionLayout: (layout: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  }) => void;
  addElement: (elementData: Omit<LabelElement, "id" | "selected">) => void;
  updateElement: (id: string, updates: Partial<LabelElement>) => void;
  deleteElement: (id: string) => void;
  selectElement: (id: string | null) => void;
  duplicateElement: (id: string) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  moveLayerUp: (id: string) => void;
  moveLayerDown: (id: string) => void;
  flipHorizontal: (id: string) => void;
  flipVertical: (id: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  saveHistory: () => void;
  exportCanvas: () => Promise<string>;
}

const generateId = () =>
  `element_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

/** Clamp description layout so the block stays fully inside the canvas (not hidden outside). */
function clampDescriptionToCanvas(
  x: number,
  y: number,
  width: number,
  height: number,
  orientation: DescriptionOrientation,
  canvasWidth: number,
  canvasHeight: number,
): { x: number; y: number; width: number; height: number } {
  const w = Math.max(
    50,
    Math.min(width, orientation === "vertical" ? canvasHeight : canvasWidth),
  );
  const h = Math.max(
    30,
    Math.min(height, orientation === "vertical" ? canvasWidth : canvasHeight),
  );
  if (orientation === "vertical") {
    // Vertical (rotation 90°): strip in stage from (x-h, y) to (x, y+w)
    const xClamp = Math.max(h, Math.min(canvasWidth, x));
    const yClamp = Math.max(0, Math.min(canvasHeight - w, y));
    return { x: xClamp, y: yClamp, width: w, height: h };
  } else {
    // Horizontal: strip from (x, y) to (x+w, y+h)
    const xClamp = Math.max(0, Math.min(canvasWidth - w, x));
    const yClamp = Math.max(0, Math.min(canvasHeight - h, y));
    return { x: xClamp, y: yClamp, width: w, height: h };
  }
}

// Helper function to draw element on canvas (used by export and preview)
export function drawElementOnCanvas(
  ctx: CanvasRenderingContext2D,
  element: LabelElement,
  canvasWidth: number,
  canvasHeight: number,
  preloadedImage?: HTMLImageElement,
) {
  ctx.save();

  // Konva rotates around the center of the element
  // Calculate center point (same as Konva's default rotation point)
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;

  // Apply transforms in the correct order to match Konva:
  // 1. Translate to center (rotation point)
  // 2. Rotate
  // 3. Scale
  // 4. Translate back to draw at original position
  ctx.translate(centerX, centerY);
  ctx.rotate((element.rotation * Math.PI) / 180);
  ctx.scale(element.scaleX || 1, element.scaleY || 1);
  ctx.translate(-centerX, -centerY);

  if (element.type === "image") {
    // Draw image (use preloaded image if provided, otherwise try to load)
    if (preloadedImage && preloadedImage.complete) {
      ctx.drawImage(
        preloadedImage,
        element.x,
        element.y,
        element.width,
        element.height,
      );
    } else {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, element.x, element.y, element.width, element.height);
      };
      img.src = element.data;
    }
  } else if (element.type === "text") {
    // Draw text
    ctx.fillStyle = element.color || "#000000";
    ctx.strokeStyle = element.color || "#000000";

    // Build font string
    const fontStyle = element.fontStyle || "normal";
    const fontWeight = element.fontWeight || "normal";
    const fontSize = element.fontSize || 24;
    const fontFamily = element.fontFamily || "Arial";
    ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;

    ctx.textAlign = element.textAlign || "left";
    ctx.textBaseline = "top";

    // Calculate text position based on alignment
    let textX = element.x;
    if (element.textAlign === "center") {
      textX = element.x + element.width / 2;
    } else if (element.textAlign === "right") {
      textX = element.x + element.width;
    }

    // Apply letter spacing by drawing characters individually
    const text = element.data || ""; // Ensure text is always a string, even if empty
    const letterSpacing = element.letterSpacing || 0;

    // Only draw text if it's not empty
    if (text.length > 0) {
      if (letterSpacing === 0) {
        ctx.fillText(text, textX, element.y);
      } else {
        let currentX = textX;
        for (let i = 0; i < text.length; i++) {
          ctx.fillText(text[i], currentX, element.y);
          const metrics = ctx.measureText(text[i]);
          currentX += metrics.width + letterSpacing;
        }
      }

      // Draw underline if needed
      if (element.textDecoration === "underline") {
        const metrics = ctx.measureText(text);
        const fontSize = element.fontSize || 24;
        const underlineY = element.y + fontSize;
        ctx.beginPath();
        ctx.moveTo(textX, underlineY);

        if (letterSpacing === 0) {
          ctx.lineTo(textX + metrics.width, underlineY);
        } else {
          let currentX = textX;
          for (let i = 0; i < text.length; i++) {
            const charMetrics = ctx.measureText(text[i]);
            currentX += charMetrics.width + letterSpacing;
          }
          ctx.lineTo(currentX - letterSpacing, underlineY);
        }
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

export const useLabelEditorStore = create<LabelEditorState>((set, get) => ({
  // Initial state (description: vertical by default, transparent bg, black font; position/size editable)
  backgroundColor: "#ffffff",
  descriptionBgColor: "transparent",
  descriptionFontColor: "#000000",
  descriptionOrientation: "vertical",
  descriptionX: 2000,
  descriptionY: 0,
  descriptionWidth: 544,
  descriptionHeight: 143,
  elements: [],
  history: [],
  historyIndex: -1,
  maxHistorySize: 50,
  canvasWidth: 2000,
  canvasHeight: 544,

  // Set background color (also syncs description section background to match canvas)
  setBackgroundColor: (color) => {
    set({ backgroundColor: color, descriptionBgColor: color });
    get().saveHistory();
  },

  setDescriptionBgColor: (color) => {
    set({ descriptionBgColor: color });
    get().saveHistory();
  },

  setDescriptionFontColor: (color) => {
    set({ descriptionFontColor: color });
    get().saveHistory();
  },

  setDescriptionOrientation: (orientation) => {
    set((state) => {
      // Fixed position and size per mode; user cannot move or resize (vertical/horizontal only)
      const x = orientation === "vertical" ? 2000 : 1456;
      const y = orientation === "vertical" ? 0 : 401;
      const width = 544;
      const height = 143;
      const clamped = clampDescriptionToCanvas(
        x,
        y,
        width,
        height,
        orientation,
        state.canvasWidth,
        state.canvasHeight,
      );
      return {
        descriptionOrientation: orientation,
        descriptionX: clamped.x,
        descriptionY: clamped.y,
        descriptionWidth: clamped.width,
        descriptionHeight: clamped.height,
      };
    });
    get().saveHistory();
  },

  setDescriptionLayout: (layout) => {
    set((state) => {
      const x = layout.x != null ? layout.x : state.descriptionX;
      const y = layout.y != null ? layout.y : state.descriptionY;
      const width =
        layout.width != null ? layout.width : state.descriptionWidth;
      const height =
        layout.height != null ? layout.height : state.descriptionHeight;
      const clamped = clampDescriptionToCanvas(
        x,
        y,
        Math.max(50, width),
        Math.max(30, height),
        state.descriptionOrientation,
        state.canvasWidth,
        state.canvasHeight,
      );
      return {
        descriptionX: clamped.x,
        descriptionY: clamped.y,
        descriptionWidth: clamped.width,
        descriptionHeight: clamped.height,
      };
    });
    get().saveHistory();
  },

  // Add element
  addElement: (elementData) => {
    const newElement: LabelElement = {
      id: generateId(),
      selected: true, // Auto-select newly added elements
      ...elementData,
    };
    set((state) => ({
      // Deselect all other elements and add new one as selected
      elements: state.elements
        .map((el) => ({ ...el, selected: false }))
        .concat(newElement),
    }));
    get().saveHistory();
  },

  // Update element
  updateElement: (id, updates) => {
    set((state) => ({
      elements: state.elements.map((el) =>
        el.id === id ? { ...el, ...updates } : el,
      ),
    }));
    // Don't save history on every update to avoid too many history entries
    // History will be saved on mouse up or when user finishes editing
  },

  // Delete element
  deleteElement: (id) => {
    set((state) => ({
      elements: state.elements.filter((el) => el.id !== id),
    }));
    get().saveHistory();
  },

  // Select element (deselect others)
  selectElement: (id) => {
    set((state) => ({
      elements: state.elements.map((el) => ({
        ...el,
        selected: el.id === id,
      })),
    }));
  },

  // Duplicate element
  duplicateElement: (id) => {
    const element = get().elements.find((el) => el.id === id);
    if (element) {
      const newElement: LabelElement = {
        ...element,
        id: generateId(),
        selected: false,
        x: element.x + 20,
        y: element.y + 20,
      };
      set((state) => ({
        elements: [...state.elements, newElement],
      }));
      get().saveHistory();
    }
  },

  // Bring to front
  bringToFront: (id) => {
    set((state) => {
      const element = state.elements.find((el) => el.id === id);
      if (!element) return state;
      const otherElements = state.elements.filter((el) => el.id !== id);
      return {
        elements: [...otherElements, element],
      };
    });
    get().saveHistory();
  },

  // Send to back
  sendToBack: (id) => {
    set((state) => {
      const element = state.elements.find((el) => el.id === id);
      if (!element) return state;
      const otherElements = state.elements.filter((el) => el.id !== id);
      return {
        elements: [element, ...otherElements],
      };
    });
    get().saveHistory();
  },

  // Move layer up one step (higher z-index)
  moveLayerUp: (id) => {
    set((state) => {
      const idx = state.elements.findIndex((el) => el.id === id);
      if (idx < 0 || idx >= state.elements.length - 1) return state;
      const next = [...state.elements];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return { elements: next };
    });
    get().saveHistory();
  },

  // Move layer down one step (lower z-index)
  moveLayerDown: (id) => {
    set((state) => {
      const idx = state.elements.findIndex((el) => el.id === id);
      if (idx <= 0) return state;
      const next = [...state.elements];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return { elements: next };
    });
    get().saveHistory();
  },

  // Flip horizontal
  flipHorizontal: (id) => {
    set((state) => ({
      elements: state.elements.map((el) =>
        el.id === id ? { ...el, scaleX: -el.scaleX } : el,
      ),
    }));
    get().saveHistory();
  },

  // Flip vertical
  flipVertical: (id) => {
    set((state) => ({
      elements: state.elements.map((el) =>
        el.id === id ? { ...el, scaleY: -el.scaleY } : el,
      ),
    }));
    get().saveHistory();
  },

  // Save history
  saveHistory: () => {
    const state = get();
    const newHistory = state.history.slice(0, state.historyIndex + 1);
    const newState = {
      backgroundColor: state.backgroundColor,
      descriptionBgColor: state.descriptionBgColor,
      descriptionFontColor: state.descriptionFontColor,
      descriptionOrientation: state.descriptionOrientation,
      descriptionX: state.descriptionX,
      descriptionY: state.descriptionY,
      descriptionWidth: state.descriptionWidth,
      descriptionHeight: state.descriptionHeight,
      elements: JSON.parse(JSON.stringify(state.elements)), // Deep clone
    };

    newHistory.push(newState);

    // Limit history size
    if (newHistory.length > state.maxHistorySize) {
      newHistory.shift();
    } else {
      set({ historyIndex: state.historyIndex + 1 });
    }

    set({ history: newHistory });
  },

  // Undo
  undo: () => {
    const state = get();
    if (state.historyIndex > 0) {
      const previousState = state.history[state.historyIndex - 1];
      set({
        backgroundColor: previousState.backgroundColor,
        descriptionBgColor:
          previousState.descriptionBgColor ?? previousState.backgroundColor,
        descriptionFontColor: previousState.descriptionFontColor ?? "#000000",
        descriptionOrientation:
          previousState.descriptionOrientation ?? "vertical",
        descriptionX: previousState.descriptionX ?? state.canvasWidth,
        descriptionY: previousState.descriptionY ?? 0,
        descriptionWidth: previousState.descriptionWidth ?? state.canvasHeight,
        descriptionHeight: previousState.descriptionHeight ?? 143,
        elements: JSON.parse(JSON.stringify(previousState.elements)),
        historyIndex: state.historyIndex - 1,
      });
    }
  },

  // Redo
  redo: () => {
    const state = get();
    if (state.historyIndex < state.history.length - 1) {
      const nextState = state.history[state.historyIndex + 1];
      set({
        backgroundColor: nextState.backgroundColor,
        descriptionBgColor:
          nextState.descriptionBgColor ?? nextState.backgroundColor,
        descriptionFontColor: nextState.descriptionFontColor ?? "#000000",
        descriptionOrientation: nextState.descriptionOrientation ?? "vertical",
        descriptionX: nextState.descriptionX ?? state.canvasWidth,
        descriptionY: nextState.descriptionY ?? 0,
        descriptionWidth: nextState.descriptionWidth ?? state.canvasHeight,
        descriptionHeight: nextState.descriptionHeight ?? 143,
        elements: JSON.parse(JSON.stringify(nextState.elements)),
        historyIndex: state.historyIndex + 1,
      });
    }
  },

  // Can undo
  canUndo: () => {
    return get().historyIndex > 0;
  },

  // Can redo
  canRedo: () => {
    const state = get();
    return state.historyIndex < state.history.length - 1;
  },

  // Reset to initial state (clear elements, reset colors/layout, clear history)
  reset: () => {
    set({
      backgroundColor: "#ffffff",
      descriptionBgColor: "transparent",
      descriptionFontColor: "#000000",
      descriptionOrientation: "vertical",
      descriptionX: 2000,
      descriptionY: 0,
      descriptionWidth: 544,
      descriptionHeight: 143,
      elements: [],
      history: [],
      historyIndex: -1,
    });
  },

  // Export canvas
  exportCanvas: async () => {
    return new Promise<string>((resolve) => {
      const state = get();
      const canvas = document.createElement("canvas");
      canvas.width = state.canvasWidth;
      canvas.height = state.canvasHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve("");
        return;
      }

      // Draw background
      ctx.fillStyle = state.backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw grid pattern for transparency indication
      if (
        state.backgroundColor === "transparent" ||
        state.backgroundColor.includes("rgba")
      ) {
        const gridSize = 20;
        ctx.fillStyle = "#f0f0f0";
        for (let x = 0; x < canvas.width; x += gridSize * 2) {
          for (let y = 0; y < canvas.height; y += gridSize * 2) {
            ctx.fillRect(x, y, gridSize, gridSize);
            ctx.fillRect(x + gridSize, y + gridSize, gridSize, gridSize);
          }
        }
      }

      // Draw elements in array order (index 0 = back, last = front)
      const drawCompanyDescription = () => {
        const COMPANY_DESC_TEXT = `Bottled with Superior Quality High pH Alkaline Water
Bottled by/ Embouteillee par:
Emerald Water Inc, Regina, Sk
www.emeraldwater.ca 306-791-2291`;
        const COMPANY_DESC_FONT_SIZE = 20;
        const COMPANY_DESC_PADDING = 25;
        const dx = state.descriptionX;
        const dy = state.descriptionY;
        const dw = state.descriptionWidth;
        const dh = state.descriptionHeight;
        const isVertical = state.descriptionOrientation === "vertical";

        ctx.save();
        ctx.translate(dx, dy);
        if (isVertical) ctx.rotate(Math.PI / 2);

        const isTransparent =
          !state.descriptionBgColor ||
          state.descriptionBgColor === "transparent" ||
          state.descriptionBgColor.startsWith("rgba(0,0,0,0");
        if (!isTransparent) {
          ctx.fillStyle = state.descriptionBgColor;
          ctx.fillRect(0, 0, dw, dh);
        }

        ctx.fillStyle = state.descriptionFontColor || "#000000";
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

      const imageUrls = [
        ...new Set(
          state.elements
            .filter((el) => el.type === "image")
            .map((el) => el.data),
        ),
      ];

      if (imageUrls.length === 0) {
        state.elements.forEach((element) => {
          drawElementOnCanvas(
            ctx,
            element,
            state.canvasWidth,
            state.canvasHeight,
          );
        });
        drawCompanyDescription();
        resolve(canvas.toDataURL("image/png"));
        return;
      }

      const imageMap = new Map<string, HTMLImageElement>();
      let loadedCount = 0;

      imageUrls.forEach((src) => {
        const img = new Image();
        img.onload = () => {
          imageMap.set(src, img);
          loadedCount++;
          if (loadedCount === imageUrls.length) {
            state.elements.forEach((element) => {
              const preloaded =
                element.type === "image" ? imageMap.get(element.data) : undefined;
              drawElementOnCanvas(
                ctx,
                element,
                state.canvasWidth,
                state.canvasHeight,
                preloaded,
              );
            });
            drawCompanyDescription();
            resolve(canvas.toDataURL("image/png"));
          }
        };
        img.onerror = () => {
          loadedCount++;
          if (loadedCount === imageUrls.length) {
            state.elements.forEach((element) => {
              const preloaded =
                element.type === "image" ? imageMap.get(element.data) : undefined;
              drawElementOnCanvas(
                ctx,
                element,
                state.canvasWidth,
                state.canvasHeight,
                preloaded,
              );
            });
            drawCompanyDescription();
            resolve(canvas.toDataURL("image/png"));
          }
        };
        img.src = src;
      });
    });
  },
}));
