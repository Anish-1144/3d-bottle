'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useDesignStore as useDesignDataStore, useCartStore } from '@/lib/store';
import { useDesignStore } from '@/store/useDesignStore';
import { useLabelEditorStore } from '@/store/useLabelEditorStore';
import { designAPI } from '@/lib/api';
import Bottle3D from '@/components/Bottle3D';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import Footer from '@/components/Footer';
import DesignPanel from '@/components/DesignPanel';
import DesignPageMobile from '@/components/DesignPageMobile';
import ImageCropModal from '@/components/ui/ImageCropModal';
import { calculateOrderPrice, MINIMUM_BOTTLES, CUSTOM_CAP_MIN_QUANTITY, isBaseCapColorHex, hexToCapColor, type CapColor } from '@/lib/pricing';
import { useLoading } from '@/components/LoadingContext';
import EmailModal from '@/components/ui/EmailModal';
import { cartAPI } from '@/lib/api';
import { indexedDBManager } from '@/lib/indexedDB';

export default function DesignPage() {
  const router = useRouter();
  const { currentDesign, setCurrentDesign } = useDesignDataStore();
  const { capColor, setCapColor, labelTexture, setLabelTexture } = useDesignStore();
  const { addToCart, items: cartItems } = useCartStore();
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [pendingCartItem, setPendingCartItem] = useState<any>(null);
  const [savingCart, setSavingCart] = useState(false);
  const { exportCanvas: exportLabelCanvas, elements: labelEditorElements } = useLabelEditorStore();
  const { setLoading } = useLoading();
  const [activeTab, setActiveTab] = useState<string | null>('label-design');
  // Track the current design mode to ensure proper state management
  const [designMode, setDesignMode] = useState<'uploaded' | 'designed' | null>(null);
  const [labelData, setLabelData] = useState({
    text: '',
    fontSize: 24,
    fontFamily: 'Arial',
    textColor: '#000000',
    backgroundColor: '#ffffff',
    backgroundType: 'solid' as 'solid' | 'gradient',
    gradientStart: '#ffffff',
    gradientEnd: '#ffffff',
    image: null as string | null,
    imagePosition: { x: 0, y: 0 },
    imageSize: { width: 200, height: 200 },
    imageRotation: 0,
  });

  // Check for pending tab from navigation (e.g., from orders page)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const pendingTab = sessionStorage.getItem('pendingTab');
      if (pendingTab) {
        setLoading(true);
        setActiveTab(pendingTab);
        sessionStorage.removeItem('pendingTab');
        // Hide loading after tab change completes
        setTimeout(() => {
          setLoading(false);
        }, 300);
      }
    }
  }, [setLoading]);

  // Handle tab changes - reset state when switching tabs
  useEffect(() => {
    if (activeTab === 'upload') {
      // When switching to Upload tab: clear label editor elements and reset bottle to default
      const { elements } = useLabelEditorStore.getState();
      if (elements.length > 0) {
        useLabelEditorStore.setState({ 
          elements: [], 
          history: [], 
          historyIndex: -1,
          backgroundColor: '#ffffff'
        });
      }
      // Reset design mode
      setDesignMode(null);
      // Clear label texture to show default bottle
      setLabelTexture(null);
    } else if (activeTab === 'label-design') {
      // When switching to Label Design tab: clear uploaded image
      setLabelData(prev => {
        if (prev.image) {
          return { ...prev, image: null };
        }
        return prev;
      });
      // Reset design mode
      setDesignMode(null);
    }
    
    // Hide loading after tab change effects complete
    const timer = setTimeout(() => {
      setLoading(false);
    }, 200);
    
    return () => clearTimeout(timer);
  }, [activeTab, setLoading, setLabelTexture]);
  const [showColorPicker, setShowColorPicker] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [showCropModal, setShowCropModal] = useState(false);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Mobile layout: single column with 3D view, label editor, and bottom nav (Design | Cart | My Order)
  const [isMobileLayout, setIsMobileLayout] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const handler = () => setIsMobileLayout(mq.matches);
    handler(); // set initial
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Auth is no longer required for design page

  const generateLabelImage = async (): Promise<string> => {
    // Priority 1: Always use label editor export when available — it includes background, description block, and any elements.
    // (Previously we only did this when there were elements, so description-only designs showed nothing in cart.)
    try {
      const exportedImage = await exportLabelCanvas();
      if (exportedImage && exportedImage.length > 100) {
        setLabelTexture(exportedImage);
        return exportedImage;
      }
    } catch (error) {
      console.warn('Label editor export failed, using fallback', error);
    }

    // Priority 2: If design mode is 'uploaded' and no editor export, use the uploaded image
    if (designMode === 'uploaded' && labelData.image) {
      setLabelTexture(labelData.image);
      return labelData.image;
    }

    // Priority 3: Fallback to old method (for legacy support)
    const canvas = canvasRef.current;
    if (!canvas) {
      // If no canvas and no image, return empty or use uploaded image
      if (labelData.image) {
        return labelData.image;
      }
      return '';
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (labelData.image) {
        return labelData.image;
      }
      return '';
    }

    canvas.width = 2010; // Match label editor canvas size
    canvas.height = 544;

    // Draw background
    if (labelData.backgroundType === 'gradient') {
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, labelData.gradientStart);
      gradient.addColorStop(1, labelData.gradientEnd);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = labelData.backgroundColor || '#ffffff';
    }
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw uploaded image if exists (full canvas)
    if (labelData.image) {
      const imageSrc = labelData.image;
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = () => {
          // Draw image to fill canvas (centered and scaled to fit)
          const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
          const scaledWidth = img.width * scale;
          const scaledHeight = img.height * scale;
          const x = (canvas.width - scaledWidth) / 2;
          const y = (canvas.height - scaledHeight) / 2;
          
          ctx.drawImage(img, x, y, scaledWidth, scaledHeight);
          resolve(null);
        };
        img.onerror = reject;
        img.src = imageSrc;
      });
    }

    // Draw text (only if no uploaded image or if explicitly set)
    if (labelData.text && !labelData.image) {
      ctx.fillStyle = labelData.textColor || '#000000';
      ctx.font = `${labelData.fontSize || 24}px ${labelData.fontFamily || 'Arial'}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelData.text, canvas.width / 2, canvas.height / 2);
    }

    const imageData = canvas.toDataURL('image/png');
    setLabelTexture(imageData);
    return imageData;
  };

  const captureBottleSnapshot = async (): Promise<string> => {
    return generateLabelImage();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const imageData = event.target?.result as string;
        setImageToCrop(imageData);
        setShowCropModal(true);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropSave = (croppedImage: string) => {
    // Clear label editor elements when user uploads an image
    // This ensures uploaded image takes priority over any existing label design
    const { elements } = useLabelEditorStore.getState();
    if (elements.length > 0) {
      // Clear all elements and reset background
      useLabelEditorStore.setState({ 
        elements: [], 
        history: [], 
        historyIndex: -1,
        backgroundColor: '#ffffff'
      });
    }
    
    // Set design mode to uploaded
    setDesignMode('uploaded');
    
    // Clear any previous design data and set uploaded image
    setLabelData({ 
      text: '',
      fontSize: 24,
      fontFamily: 'Arial',
      textColor: '#000000',
      backgroundColor: '#ffffff',
      backgroundType: 'solid' as 'solid' | 'gradient',
      gradientStart: '#ffffff',
      gradientEnd: '#ffffff',
      image: croppedImage,
      imagePosition: { x: 0, y: 0 },
      imageSize: { width: 200, height: 200 },
      imageRotation: 0,
    });
    setLabelTexture(croppedImage);
    setShowCropModal(false);
    setImageToCrop(null);
  };

  const handleSaveDesign = async (): Promise<typeof currentDesign | null> => {
    setSaving(true);
    try {
      const labelImage = await generateLabelImage();
      const bottleSnapshot = await captureBottleSnapshot();
      const printPdf = labelImage;

      const currentElements = useLabelEditorStore.getState().elements;
      const hasLabelEditorElements = currentElements && currentElements.length > 0;
      
      let hasDesignedLabel = false;
      let hasUploadedImage = false;
      
      if (designMode === 'designed' || (hasLabelEditorElements && designMode !== 'uploaded')) {
        hasDesignedLabel = true;
      } else if (designMode === 'uploaded' || (labelData.image && !hasLabelEditorElements)) {
        hasUploadedImage = true;
      }
      
      const designSource = hasDesignedLabel ? 'designed' : hasUploadedImage ? 'uploaded' : 'legacy';

      // Save design JSON to backend WITHOUT images (images stay local until payment)
      const designData = {
        design_json: {
          labelData,
          capColor,
          designSource,
          hasUploadedImage,
          hasDesignedLabel,
        },
        is_draft: false,
        ...(currentDesign?._id && { design_id: currentDesign._id }),
      };

      try {
        const savedDesign = await designAPI.saveDesign(designData);
        
        // Store base64 images in IndexedDB (will be uploaded to S3 after payment)
        if (savedDesign._id && indexedDBManager.isAvailable()) {
          await indexedDBManager.savePendingImages(savedDesign._id, {
            label_image: labelImage,
            print_pdf: printPdf,
            bottle_snapshot: bottleSnapshot,
          });
        }

        // Keep base64 images on the local design object for display/cart
        const designWithImages = {
          ...savedDesign,
          label_image: labelImage,
          print_pdf: printPdf,
          bottle_snapshot: bottleSnapshot,
        };
        setCurrentDesign(designWithImages);
        if (labelImage) setLabelTexture(labelImage);
        return designWithImages as typeof currentDesign;
      } catch (saveError: any) {
        console.warn('Failed to save design to server, using local ID:', saveError);
        const localId = `local-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const localDesign = {
          _id: localId,
          ...designData,
          label_image: labelImage,
          print_pdf: printPdf,
          bottle_snapshot: bottleSnapshot,
          is_draft: true,
        };

        if (indexedDBManager.isAvailable()) {
          await indexedDBManager.savePendingImages(localId, {
            label_image: labelImage,
            print_pdf: printPdf,
            bottle_snapshot: bottleSnapshot,
          });
        }

        setCurrentDesign(localDesign);
        if (labelImage) setLabelTexture(labelImage);
        console.warn('Design saved locally. Will be saved to server when connection is available.');
        return localDesign as typeof currentDesign;
      }
    } catch (error: any) {
      console.error('Error in handleSaveDesign:', error);
      alert('Error saving design: ' + (error.message || 'Please check your connection and try again.'));
      return null;
    } finally {
      setSaving(false);
    }
  };


  // Reset design state to default (fresh/newly)
  const resetDesignState = () => {
    // Clear label texture (reset 3D model to default)
    setLabelTexture(null);
    
    // Clear current design
    setCurrentDesign(null);
    
    // Clear label editor elements
    useLabelEditorStore.setState({ 
      elements: [], 
      history: [], 
      historyIndex: -1,
      backgroundColor: '#ffffff'
    });
    
    // Reset label data
    setLabelData({
      text: '',
      fontSize: 24,
      fontFamily: 'Arial',
      textColor: '#000000',
      backgroundColor: '#ffffff',
      backgroundType: 'solid' as 'solid' | 'gradient',
      gradientStart: '#ffffff',
      gradientEnd: '#ffffff',
      image: null,
      imagePosition: { x: 0, y: 0 },
      imageSize: { width: 200, height: 200 },
      imageRotation: 0,
    });
    
    // Reset design mode
    setDesignMode(null);
    
    // Reset cap color to default
    setCapColor('#ffffff');
  };

  const handleAddToCart = async () => {
    setIsAddingToCart(true);
    try {
      // Always persist the latest design before carting.
      const saved = await handleSaveDesign();
      const designToAdd = saved ?? useDesignDataStore.getState().currentDesign;
      
      if (designToAdd && designToAdd._id) {
        const designId = String(designToAdd._id);
        if (designId.startsWith('local-')) {
          alert('Could not save design to server. Please check your connection, save again, then add to cart.');
          return;
        }

        const capColorHex = capColor || '#ffffff';
        const capColorType: CapColor = hexToCapColor(capColorHex);
        const isCustomCap = !isBaseCapColorHex(capColorHex);
        const initialQuantity = isCustomCap ? CUSTOM_CAP_MIN_QUANTITY : MINIMUM_BOTTLES;
        
        const pricing = calculateOrderPrice({
          quantity: initialQuantity,
          capColor: capColorType,
          shrinkWrap: false,
          shippingMethod: 'pickup',
          hasSetupFee: false,
        });
        
        const cartItem = {
          design_id: designId,
          design: designToAdd,
          quantity: initialQuantity,
          price: pricing.subtotal,
          capColor: capColorType,
          capColorHex: capColorHex.startsWith('#') ? capColorHex : `#${capColorHex}`,
          shrinkWrap: false,
        };

        const savedEmail =
          typeof window !== 'undefined' ? localStorage.getItem('cartEmail') : null;

        if (savedEmail) {
          const itemsToSave = [...useCartStore.getState().items, cartItem];
          try {
            await cartAPI.saveCart(savedEmail, itemsToSave);
          } catch (err) {
            console.warn('Failed to save cart to server, continuing with local cart:', err);
          }
          addToCart(cartItem);
          resetDesignState();
          router.push('/cart');
          return;
        }

        setPendingCartItem(cartItem);
        setIsAddingToCart(false);
        setShowEmailModal(true);
      } else {
        alert('Please save your design first before adding to cart.');
      }
    } catch (error: any) {
      console.error('Error adding to cart:', error);
      alert('Error adding design to cart: ' + (error.message || 'Please try again.'));
    } finally {
      setIsAddingToCart(false);
    }
  };

  const handleEmailSubmit = async (email: string) => {
    if (!pendingCartItem) {
      throw new Error('No cart item to save');
    }

    setSavingCart(true);
    try {
      // Save email for next time so we don't prompt again
      if (typeof window !== 'undefined') {
        localStorage.setItem('cartEmail', email);
      }

      // Save full cart (existing + pending item) to database
      const itemsToSave = [...useCartStore.getState().items, pendingCartItem];
      await cartAPI.saveCart(email, itemsToSave);

      // Add to local cart store AFTER successful save
      addToCart(pendingCartItem);
      resetDesignState();

      // Close modal and clear pending item, then redirect to cart
      setShowEmailModal(false);
      setPendingCartItem(null);
      router.push('/cart');
    } catch (error: any) {
      console.error('Error saving cart:', error);
      throw new Error(error.message || 'Failed to save cart. Please try again.');
    } finally {
      setSavingCart(false);
    }
  };

  // Mobile layout: 3D view + label editor + bottom nav (Design | Cart | My Order)
  if (isMobileLayout) {
    return (
      <>
        <DesignPageMobile
          activeTab={activeTab}
          onTabChange={(tab) => {
            if (tab !== activeTab) setLoading(true);
            setActiveTab(tab);
          }}
          labelData={labelData}
          setLabelData={setLabelData}
          capColor={capColor}
          setCapColor={setCapColor}
          setLabelTexture={setLabelTexture}
          showColorPicker={showColorPicker}
          setShowColorPicker={setShowColorPicker}
          onImageUpload={handleImageUpload}
          fileInputRef={fileInputRef}
          onSaveDesign={handleSaveDesign}
          saving={saving}
          currentDesign={currentDesign}
          onAddToCart={handleAddToCart}
          isAddingToCart={isAddingToCart}
          cartItems={cartItems}
          onDesignModeChange={setDesignMode}
        />
        <canvas ref={canvasRef} className="hidden" />
        {showCropModal && imageToCrop && (
          <ImageCropModal
            imageSrc={imageToCrop}
            onClose={() => {
              setShowCropModal(false);
              setImageToCrop(null);
            }}
            onSave={handleCropSave}
          />
        )}
        <EmailModal
          isOpen={showEmailModal}
          onClose={() => {
            setShowEmailModal(false);
            setPendingCartItem(null);
          }}
          onEmailSubmit={handleEmailSubmit}
          loading={savingCart}
        />
      </>
    );
  }

  // Desktop layout: Header, Sidebar, DesignPanel, 3D view, Footer
  return (
    <div className="flex flex-col h-screen transition-colors" style={{ backgroundColor: 'var(--background)' }}>
      <Header />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar 
          activeTab={activeTab} 
          onTabChange={(tab) => {
            if (tab !== activeTab) setLoading(true);
            setActiveTab(tab);
          }} 
        />
        
        {activeTab && (
          <DesignPanel
            activeTab={activeTab}
            onClose={() => setActiveTab(null)}
            labelData={labelData}
            setLabelData={setLabelData}
            capColor={capColor}
            setCapColor={setCapColor}
            setLabelTexture={setLabelTexture}
            showColorPicker={showColorPicker}
            setShowColorPicker={setShowColorPicker}
            onImageUpload={handleImageUpload}
            fileInputRef={fileInputRef}
            onSaveDesign={handleSaveDesign}
            saving={saving}
            currentDesign={currentDesign}
            onAddToCart={handleAddToCart}
            isAddingToCart={isAddingToCart}
            cartItems={cartItems}
            onDesignModeChange={setDesignMode}
          />
        )}
        
        {activeTab !== 'cart' && activeTab !== 'ticket' && (
          <main className={`flex-1 overflow-hidden ${activeTab ? 'w-[65%]' : 'w-full'}`}>
            <div className="h-full bg-[#1E1E1E]">
              <Bottle3D />
            </div>
          </main>
        )}
      </div>

      {activeTab !== 'cart' && <Footer onAddToCart={handleAddToCart} isAddingToCart={isAddingToCart} />}
      
      <canvas ref={canvasRef} className="hidden" />

      {showCropModal && imageToCrop && (
        <ImageCropModal
          imageSrc={imageToCrop}
          onClose={() => {
            setShowCropModal(false);
            setImageToCrop(null);
          }}
          onSave={handleCropSave}
        />
      )}

      <EmailModal
        isOpen={showEmailModal}
        onClose={() => {
          setShowEmailModal(false);
          setPendingCartItem(null);
        }}
        onEmailSubmit={handleEmailSubmit}
        loading={savingCart}
      />
    </div>
  );
}
