// IndexedDB utility for storing large data like cart items with images

const DB_NAME = 'emeraldWaterDB';
const DB_VERSION = 2;
const CART_STORE = 'cartItems';
const DESIGN_STORE = 'designs';
const PENDING_IMAGES_STORE = 'pendingLabelImages';

interface DBOptions {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
}

function isInvalidDbConnectionError(e: unknown): boolean {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as DOMException).name) : '';
  const message =
    e && typeof e === 'object' && 'message' in e ? String((e as Error).message) : String(e ?? '');
  return (
    name === 'InvalidStateError' ||
    message.includes('closing') ||
    message.includes('closed') ||
    message.includes('Connection is closing')
  );
}

class IndexedDBManager {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<IDBDatabase> | null = null;

  /** Drop cached handle so the next open() gets a fresh connection (e.g. after HMR or versionchange). */
  private resetConnection(): void {
    try {
      if (this.db) {
        this.db.close();
      }
    } catch {
      // ignore
    }
    this.db = null;
    this.initPromise = null;
  }

  private wireDbLifecycle(db: IDBDatabase): void {
    db.onversionchange = () => {
      try {
        db.close();
      } catch {
        // ignore
      }
      this.db = null;
      this.initPromise = null;
    };
    db.onclose = () => {
      this.db = null;
      this.initPromise = null;
    };
  }

  /** Open transaction; on stale/closed connection, reset and retry. */
  private async withConnection<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const db = await this.getDB();
        return await run(db);
      } catch (e) {
        lastError = e;
        if (attempt < 2 && isInvalidDbConnectionError(e)) {
          this.resetConnection();
          await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
          continue;
        }
        throw e;
      }
    }
    throw lastError;
  }

  private async initDB(): Promise<IDBDatabase> {
    if (this.db) {
      return this.db;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        reject(new Error('IndexedDB is not available'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        this.initPromise = null;
        reject(new Error(`IndexedDB error: ${request.error}`));
      };

      request.onsuccess = () => {
        const database = request.result;
        this.wireDbLifecycle(database);
        this.db = database;
        resolve(this.db);
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains(CART_STORE)) {
          const cartStore = db.createObjectStore(CART_STORE, { keyPath: 'design_id' });
          cartStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(DESIGN_STORE)) {
          const designStore = db.createObjectStore(DESIGN_STORE, { keyPath: '_id' });
          designStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(PENDING_IMAGES_STORE)) {
          const pendingStore = db.createObjectStore(PENDING_IMAGES_STORE, { keyPath: 'design_id' });
          pendingStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
    });

    return this.initPromise;
  }

  async getDB(): Promise<IDBDatabase> {
    try {
      return await this.initDB();
    } catch (error) {
      console.error('Failed to initialize IndexedDB:', error);
      throw error;
    }
  }

  // Cart operations
  async saveCartItem(item: any): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([CART_STORE], 'readwrite');
        const store = transaction.objectStore(CART_STORE);

        const itemWithTimestamp = {
          ...item,
          timestamp: Date.now(),
        };

        await new Promise<void>((resolve, reject) => {
          const request = store.put(itemWithTimestamp);
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error saving cart item to IndexedDB:', error);
      throw error;
    }
  }

  async getAllCartItems(): Promise<any[]> {
    try {
      return await this.withConnection(async (db) => {
        const transaction = db.transaction([CART_STORE], 'readonly');
        const store = transaction.objectStore(CART_STORE);

        return new Promise((resolve, reject) => {
          const request = store.getAll();
          request.onsuccess = () => {
            const items = request.result || [];
            resolve(items.map(({ timestamp, ...item }) => item));
          };
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error getting cart items from IndexedDB:', error);
      return [];
    }
  }

  async removeCartItem(designId: string): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([CART_STORE], 'readwrite');
        const store = transaction.objectStore(CART_STORE);

        await new Promise<void>((resolve, reject) => {
          const request = store.delete(designId);
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error removing cart item from IndexedDB:', error);
      throw error;
    }
  }

  async clearCart(): Promise<void> {
    const maxAttempts = 4;
    let lastError: unknown;
    for (let i = 0; i < maxAttempts; i++) {
      try {
        await this.withConnection(async (db) => {
          const transaction = db.transaction([CART_STORE], 'readwrite');
          const store = transaction.objectStore(CART_STORE);

          await new Promise<void>((resolve, reject) => {
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
          });
        });
        return;
      } catch (error) {
        lastError = error;
        if (i < maxAttempts - 1) {
          console.warn(`[IndexedDB] clearCart retry ${i + 2}/${maxAttempts}:`, error);
          this.resetConnection();
          await new Promise((r) => setTimeout(r, 50 * (i + 1)));
        }
      }
    }
    console.error('Error clearing cart from IndexedDB:', lastError);
    throw lastError;
  }

  // Design operations
  async saveDesign(design: any): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([DESIGN_STORE], 'readwrite');
        const store = transaction.objectStore(DESIGN_STORE);

        const designWithTimestamp = {
          ...design,
          timestamp: Date.now(),
        };

        await new Promise<void>((resolve, reject) => {
          const request = store.put(designWithTimestamp);
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error saving design to IndexedDB:', error);
      throw error;
    }
  }

  async getDesign(designId: string): Promise<any | null> {
    try {
      return await this.withConnection(async (db) => {
        const transaction = db.transaction([DESIGN_STORE], 'readonly');
        const store = transaction.objectStore(DESIGN_STORE);

        return new Promise((resolve, reject) => {
          const request = store.get(designId);
          request.onsuccess = () => {
            const result = request.result;
            if (result) {
              const { timestamp, ...des } = result;
              resolve(des);
            } else {
              resolve(null);
            }
          };
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error getting design from IndexedDB:', error);
      return null;
    }
  }

  // Pending label images operations (stored until payment succeeds)
  async savePendingImages(designId: string, images: { label_image: string; print_pdf: string; bottle_snapshot: string }): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([PENDING_IMAGES_STORE], 'readwrite');
        const store = transaction.objectStore(PENDING_IMAGES_STORE);

        await new Promise<void>((resolve, reject) => {
          const request = store.put({
            design_id: designId,
            ...images,
            timestamp: Date.now(),
          });
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error saving pending images to IndexedDB:', error);
      throw error;
    }
  }

  async getPendingImages(designId: string): Promise<{ label_image: string; print_pdf: string; bottle_snapshot: string } | null> {
    try {
      return await this.withConnection(async (db) => {
        const transaction = db.transaction([PENDING_IMAGES_STORE], 'readonly');
        const store = transaction.objectStore(PENDING_IMAGES_STORE);

        return new Promise((resolve, reject) => {
          const request = store.get(designId);
          request.onsuccess = () => {
            const result = request.result;
            if (result) {
              const { design_id: _d, timestamp: _t, ...imgs } = result;
              resolve(imgs);
            } else {
              resolve(null);
            }
          };
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error getting pending images from IndexedDB:', error);
      return null;
    }
  }

  async removePendingImages(designId: string): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([PENDING_IMAGES_STORE], 'readwrite');
        const store = transaction.objectStore(PENDING_IMAGES_STORE);

        await new Promise<void>((resolve, reject) => {
          const request = store.delete(designId);
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error removing pending images from IndexedDB:', error);
      throw error;
    }
  }

  async clearPendingImages(): Promise<void> {
    try {
      await this.withConnection(async (db) => {
        const transaction = db.transaction([PENDING_IMAGES_STORE], 'readwrite');
        const store = transaction.objectStore(PENDING_IMAGES_STORE);

        await new Promise<void>((resolve, reject) => {
          const request = store.clear();
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        });
      });
    } catch (error) {
      console.error('Error clearing pending images from IndexedDB:', error);
      throw error;
    }
  }

  isAvailable(): boolean {
    return typeof window !== 'undefined' && 'indexedDB' in window;
  }
}

export const indexedDBManager = new IndexedDBManager();



