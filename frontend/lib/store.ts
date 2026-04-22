import { create } from 'zustand';
import { indexedDBManager } from './indexedDB';

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company_name?: string;
  role: string;
}

interface Design {
  _id?: string;
  design_json: any;
  label_image: string;
  print_pdf: string;
  bottle_snapshot: string;
  is_draft?: boolean;
}

export type CartOrderType = 'custom_label' | 'company_label';

interface CartItem {
  design_id: string;
  design: Design;
  quantity: number;
  price: number;
  capColor?: 'white' | 'black' | 'blue' | 'other';
  /** Actual hex chosen in cap colour panel (e.g. #FFA500); used for display in cart. */
  capColorHex?: string;
  shrinkWrap?: boolean;
  /** Mirrors backend Order.order_type; omit = custom_label */
  orderType?: CartOrderType;
}

// Lightweight cart item for storage (without large image data)
interface CartItemStorage {
  design_id: string;
  design: {
    _id?: string;
    design_json: any;
    label_image: string;
    print_pdf: string;
    bottle_snapshot: string;
    is_draft?: boolean;
  };
  quantity: number;
  price: number;
  capColor?: 'white' | 'black' | 'blue' | 'other';
  capColorHex?: string;
  shrinkWrap?: boolean;
  orderType?: CartOrderType;
}

interface AuthState {
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
}

interface DesignState {
  currentDesign: Design | null;
  setCurrentDesign: (design: Design | null) => void;
  savedDesigns: Design[];
  setSavedDesigns: (designs: Design[]) => void;
}

const ORDER_NOTES_KEY = 'cart_order_notes';
/** Set on checkout success so async hydration does not restore stale IDB over an emptied cart. */
const CHECKOUT_ORDER_SUCCESS_KEY = 'checkout_order_success';

interface CartState {
  items: CartItem[];
  orderNotes: string;
  setOrderNotes: (notes: string) => void;
  addToCart: (item: CartItem) => void;
  removeFromCart: (designId: string) => void;
  updateQuantity: (designId: string, quantity: number) => void;
  setItems: (items: CartItem[]) => void;
  clearCart: () => void;
  /** Await after payment so IndexedDB is cleared before navigation / refresh (sync clearCart is not enough). */
  clearCartPersisted: () => Promise<void>;
  /** Remove only these lines from cart and await IDB/localStorage (e.g. after checkout paid for a subset). */
  removeCartItemsByDesignIdsPersisted: (designIds: string[]) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => {
  // Initialize from localStorage if available
  const initializeAuth = () => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('token');
      const userStr = localStorage.getItem('user');
      if (token && userStr) {
        try {
          const user = JSON.parse(userStr);
          return { user, token };
        } catch (error) {
          // If user data is corrupted, clear it
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          return { user: null, token: null };
        }
      }
    }
    return { user: null, token: null };
  };

  const initialState = initializeAuth();

  return {
    user: initialState.user,
    token: initialState.token,
    setAuth: (user, token) => {
      if (typeof window !== 'undefined') {
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(user));
      }
      set({ user, token });
    },
    logout: () => {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      }
      set({ user: null, token: null });
    },
  };
});

export const useDesignStore = create<DesignState>((set) => ({
  currentDesign: null,
  setCurrentDesign: (design) => set({ currentDesign: design }),
  savedDesigns: [],
  setSavedDesigns: (designs) => set({ savedDesigns: designs }),
}));

/**
 * Bumped only when the cart is cleared (post-order or explicit empty).
 * Used to (1) skip stale async hydration and (2) abort in-flight saveToStorage so an old write cannot
 * repopulate IndexedDB/localStorage after payment cleared the cart.
 */
let cartHydrationGeneration = 0;

export const useCartStore = create<CartState>((set, get) => {
  // Initialize from IndexedDB or localStorage
  const initializeCart = async (): Promise<CartItem[]> => {
    if (typeof window === 'undefined') {
      return [];
    }

    try {
      if (sessionStorage.getItem(CHECKOUT_ORDER_SUCCESS_KEY) === '1') {
        return [];
      }
    } catch (_) {}

    // If localStorage says cart is empty, trust it over IndexedDB. IDB clear can fail (InvalidStateError /
    // closing connection) while checkout still wrote {} here — otherwise the next page load would repopulate
    // from stale IDB and the cart looks "not ordered".
    try {
      const rawCart = localStorage.getItem('cart');
      if (rawCart) {
        const parsed = JSON.parse(rawCart) as { items?: unknown };
        if (Array.isArray(parsed.items) && parsed.items.length === 0) {
          if (indexedDBManager.isAvailable()) {
            void indexedDBManager.clearCart().catch(() => {});
          }
          return [];
        }
      }
    } catch (_) {}

    // Try IndexedDB first (for large data)
    if (indexedDBManager.isAvailable()) {
      try {
        const items = await indexedDBManager.getAllCartItems();
        if (items && items.length > 0) {
          console.log('Loaded cart from IndexedDB:', items.length, 'items');
          return items;
        }
      } catch (error) {
        console.warn('Error loading cart from IndexedDB, falling back to localStorage:', error);
      }
    }

    // Fallback to localStorage
    try {
      const savedCart = localStorage.getItem('cart');
      if (savedCart) {
        const parsedCart = JSON.parse(savedCart);
        const items = parsedCart.items || [];
        // Migrate to IndexedDB if available
        if (items.length > 0 && indexedDBManager.isAvailable()) {
          try {
            await indexedDBManager.clearCart();
            for (const item of items) {
              await indexedDBManager.saveCartItem(item);
            }
            // Clear localStorage after migration
            localStorage.removeItem('cart');
            console.log('Migrated cart from localStorage to IndexedDB');
          } catch (error) {
            console.warn('Failed to migrate cart to IndexedDB:', error);
          }
        }
        return items;
      }
    } catch (error) {
      console.error('Error loading cart from localStorage:', error);
      localStorage.removeItem('cart');
    }

    return [];
  };

  const getInitialOrderNotes = () => {
    if (typeof window === 'undefined') return '';
    try {
      return sessionStorage.getItem(ORDER_NOTES_KEY) || '';
    } catch {
      return '';
    }
  };

  // Initialize synchronously with empty array, then load async
  const initialState = { items: [], orderNotes: getInitialOrderNotes() };
  
  // Load cart asynchronously after store creation (may race with clearCart — see cartHydrationGeneration)
  if (typeof window !== 'undefined') {
    const hydrationSnapshot = cartHydrationGeneration;
    initializeCart().then((items) => {
      if (cartHydrationGeneration !== hydrationSnapshot) {
        return;
      }
      if (typeof window !== 'undefined') {
        try {
          if (sessionStorage.getItem(CHECKOUT_ORDER_SUCCESS_KEY) === '1') {
            return;
          }
        } catch (_) {}
      }
      if (items.length > 0) {
        set((state) => ({ ...state, items }));
      }
    });
  }

  // Save to IndexedDB (or localStorage as fallback)
  const saveToStorage = async (items: CartItem[]) => {
    if (typeof window === 'undefined') {
      return;
    }

    const saveGenSnap = cartHydrationGeneration;

    const saveStale = () => cartHydrationGeneration !== saveGenSnap;

    // Use IndexedDB if available (handles large data better)
    if (indexedDBManager.isAvailable()) {
      try {
        // Clear existing items
        await indexedDBManager.clearCart();
        if (saveStale()) return;

        for (const item of items) {
          await indexedDBManager.saveCartItem(item);
          if (saveStale()) return;
        }

        console.log('Saved cart to IndexedDB:', items.length, 'items');

        // Also save a lightweight version to localStorage as backup (no base64 images)
        try {
          if (saveStale()) return;
          const isBase64 = (s: string) => s && s.startsWith('data:');
          const lightweightItems: CartItemStorage[] = items.map(item => ({
            design_id: item.design_id,
            design: {
              _id: item.design?._id,
              design_json: item.design?.design_json,
              label_image: isBase64(item.design?.label_image) ? '' : (item.design?.label_image ?? ''),
              print_pdf: isBase64(item.design?.print_pdf) ? '' : (item.design?.print_pdf ?? ''),
              bottle_snapshot: isBase64(item.design?.bottle_snapshot) ? '' : (item.design?.bottle_snapshot ?? ''),
              is_draft: item.design?.is_draft,
            },
            quantity: item.quantity,
            price: item.price,
            capColor: item.capColor,
            capColorHex: item.capColorHex,
            shrinkWrap: item.shrinkWrap,
            orderType: item.orderType,
          }));
          localStorage.setItem('cart', JSON.stringify({ items: lightweightItems }));
        } catch (localError) {
          console.warn('Failed to save cart backup to localStorage:', localError);
        }

        return;
      } catch (error) {
        console.error('Error saving cart to IndexedDB, falling back to localStorage:', error);
        if (saveStale()) return;
        // Fall through to localStorage fallback
      }
    }

    // Fallback to localStorage
    try {
      if (saveStale()) return;
      const lightweightItems: CartItemStorage[] = items.map(item => {
        const design = item.design;
        return {
          design_id: item.design_id,
          design: {
            _id: design._id,
            design_json: design.design_json,
            label_image: design.label_image ?? '',
            print_pdf: design.print_pdf ?? '',
            bottle_snapshot: design.bottle_snapshot ?? '',
            is_draft: design.is_draft,
          },
          quantity: item.quantity,
          price: item.price,
          capColor: item.capColor,
          capColorHex: item.capColorHex,
          shrinkWrap: item.shrinkWrap,
          orderType: item.orderType,
        };
      });
      
      const cartData = JSON.stringify({ items: lightweightItems });
      
      // Check if data is too large (approximate 4MB limit for safety)
      if (cartData.length > 4 * 1024 * 1024) {
        console.warn('Cart data too large for localStorage');
        if (saveStale()) return;
        // Try saving just the last few items
        const lastItems = lightweightItems.slice(-3);
        localStorage.setItem('cart', JSON.stringify({ items: lastItems }));
        console.warn('Only the last 3 items were saved due to storage limits');
        return;
      }

      if (saveStale()) return;
      localStorage.setItem('cart', cartData);
    } catch (error: any) {
      if (error.name === 'QuotaExceededError' || error.code === 22) {
        console.error('localStorage quota exceeded');
        try {
          if (saveStale()) return;
          // Clear old cart data
          localStorage.removeItem('cart');
          // Try saving just the last item
          if (items.length > 0) {
            const lastItem = items[items.length - 1];
            const lightweightItem: CartItemStorage = {
              design_id: lastItem.design_id,
              design: {
                _id: lastItem.design._id,
                design_json: lastItem.design.design_json,
                label_image: lastItem.design.label_image ?? '',
                print_pdf: lastItem.design.print_pdf ?? '',
                bottle_snapshot: lastItem.design.bottle_snapshot ?? '',
                is_draft: lastItem.design.is_draft,
              },
              quantity: lastItem.quantity,
              price: lastItem.price,
              capColor: lastItem.capColor,
              capColorHex: lastItem.capColorHex,
              shrinkWrap: lastItem.shrinkWrap,
            };
            if (!saveStale()) {
              localStorage.setItem('cart', JSON.stringify({ items: [lightweightItem] }));
            }
            console.warn('Storage cleared. Only the most recent item was saved.');
          }
        } catch (clearError) {
          console.error('Failed to save cart:', clearError);
        }
      } else {
        console.error('Error saving cart:', error);
      }
    }
  };

  return {
    items: initialState.items,
    orderNotes: initialState.orderNotes,
    setOrderNotes: (notes: string) => {
      set({ orderNotes: notes });
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(ORDER_NOTES_KEY, notes);
        } catch (_) {}
      }
    },
    addToCart: (item) => {
      set((state) => {
        const existing = state.items.find(i => i.design_id === item.design_id);
        let newItems;
        if (existing) {
          newItems = state.items.map(i =>
            i.design_id === item.design_id ? { ...i, quantity: item.quantity } : i
          );
        } else {
          newItems = [...state.items, item];
        }
        saveToStorage(newItems);
        return { items: newItems };
      });
    },
    removeFromCart: (designId) => {
      set((state) => {
        const newItems = state.items.filter(i => i.design_id !== designId);
        if (newItems.length === 0) {
          cartHydrationGeneration += 1;
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('cart', JSON.stringify({ items: [] }));
            } catch (_) {}
          }
        }
        saveToStorage(newItems);
        if (indexedDBManager.isAvailable()) {
          indexedDBManager.removeCartItem(designId).catch(err =>
            console.warn('Failed to remove from IndexedDB:', err)
          );
        }
        return { items: newItems };
      });
    },
    updateQuantity: (designId, quantity) => {
      set((state) => {
        const newItems = state.items.map(i =>
          i.design_id === designId ? { ...i, quantity } : i
        );
        saveToStorage(newItems);
        return { items: newItems };
      });
    },
    setItems: (newItems) => {
      // Empty cart must bump generation so any in-flight saveToStorage from before cannot win the race.
      if (newItems.length === 0) {
        cartHydrationGeneration += 1;
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('cart', JSON.stringify({ items: [] }));
          } catch (_) {}
        }
      }
      set({ items: newItems });
      saveToStorage(newItems);
    },
    clearCart: () => {
      cartHydrationGeneration += 1;
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem(ORDER_NOTES_KEY);
          sessionStorage.removeItem('selectedCartItemIds');
          localStorage.setItem('cart', JSON.stringify({ items: [] }));
        } catch (_) {}
      }
      set({ items: [], orderNotes: '' });
      void saveToStorage([]);
    },
    clearCartPersisted: async () => {
      cartHydrationGeneration += 1;
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem(ORDER_NOTES_KEY);
          sessionStorage.removeItem('selectedCartItemIds');
          localStorage.setItem('cart', JSON.stringify({ items: [] }));
        } catch (_) {}
      }
      set({ items: [], orderNotes: '' });
      if (indexedDBManager.isAvailable()) {
        try {
          await indexedDBManager.clearCart();
        } catch (err) {
          console.warn('Failed to clear IndexedDB:', err);
        }
      }
      try {
        await saveToStorage([]);
      } catch (err) {
        console.warn('Failed to persist empty cart:', err);
      }
    },
    removeCartItemsByDesignIdsPersisted: async (designIds: string[]) => {
      const idSet = new Set(designIds.map((id) => String(id)));
      cartHydrationGeneration += 1;
      const remaining = get().items.filter((i) => !idSet.has(String(i.design_id)));
      if (remaining.length === 0) {
        await get().clearCartPersisted();
        return;
      }
      set({ items: remaining, orderNotes: '' });
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem(ORDER_NOTES_KEY);
        } catch (_) {}
      }
      try {
        await saveToStorage(remaining);
      } catch (err) {
        console.warn('Failed to persist cart after removing ordered items:', err);
      }
    },
  };
});

interface ThemeState {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
}

export const useThemeStore = create<ThemeState>((set, get) => {
  // Initialize theme - default to light, will be set by ThemeProvider
  const initialTheme: 'dark' | 'light' = 'light';

  return {
    theme: initialTheme,
    toggleTheme: () => {
      const newTheme = get().theme === 'dark' ? 'light' : 'dark';
      set({ theme: newTheme });
      if (typeof window !== 'undefined') {
        localStorage.setItem('theme', newTheme);
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(newTheme);
      }
    },
    setTheme: (theme) => {
      set({ theme });
      if (typeof window !== 'undefined') {
        localStorage.setItem('theme', theme);
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(theme);
      }
    },
  };
});

