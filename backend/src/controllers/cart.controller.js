const mongoose = require('mongoose');
const Cart = require('../models/Cart.model');
const Design = require('../models/Design.model');

/** True only for real Design _id values (excludes frontend `local-…` draft ids). */
function isPersistedDesignObjectId(id) {
  if (id == null) return false;
  const s = String(id);
  if (s.startsWith('local-')) return false;
  if (!mongoose.Types.ObjectId.isValid(s)) return false;
  return String(new mongoose.Types.ObjectId(s)) === s;
}

/**
 * Normalize a cart item for storage: keep only design reference to stay under MongoDB 16MB BSON limit.
 * Full design (label_image, print_pdf, bottle_snapshot, design_json) is stored in Design collection only.
 */
function normalizeItemForStorage(item) {
  const designId = item.design?._id || item.design_id;
  return {
    design_id: String(item.design_id),
    design: designId ? { _id: designId } : { _id: item.design_id },
    quantity: item.quantity,
    price: item.price,
    capColor: item.capColor,
    shrinkWrap: item.shrinkWrap,
    orderType: item.orderType === 'company_label' ? 'company_label' : 'custom_label',
  };
}

/**
 * Populate items[].design from Design collection so API returns full design (for cart display).
 */
async function populateDesigns(items) {
  if (!items || items.length === 0) return items;
  const rawIds = [...new Set(items.map((item) => item.design?._id || item.design_id).filter(Boolean))];
  const ids = rawIds.filter(isPersistedDesignObjectId);
  const designs =
    ids.length > 0
      ? await Design.find({ _id: { $in: ids } }).lean()
      : [];
  const byId = new Map(designs.map((d) => [String(d._id), d]));
  return items.map((item) => {
    const id = item.design?._id || item.design_id;
    const design = id ? byId.get(String(id)) : null;
    const plain = item && typeof item.toObject === 'function' ? item.toObject() : { ...item };
    return { ...plain, design: design || plain.design };
  });
}

// Create or update cart with email
const saveCart = async (req, res) => {
  try {
    const { email, items } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({ message: 'Email is required' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Cart items are required' });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Normalize incoming items: store only design reference to avoid BSON 16MB limit
    const normalizedIncoming = items.map(normalizeItemForStorage);

    // Find existing cart for this email
    let cart = await Cart.findOne({ 
      email: normalizedEmail, 
      is_completed: false 
    });

    if (cart) {
      // Merge items into existing cart (do not overwrite with only the last added item)
      const existingByDesignId = new Map(
        (cart.items || []).map((item) => [String(item.design_id), item])
      );

      for (const incoming of normalizedIncoming) {
        const key = String(incoming.design_id);
        if (existingByDesignId.has(key)) {
          const current = existingByDesignId.get(key);
          const base = current && typeof current.toObject === 'function' ? current.toObject() : current;
          existingByDesignId.set(key, normalizeItemForStorage({ ...base, ...incoming }));
        } else {
          existingByDesignId.set(key, incoming);
        }
      }

      cart.items = Array.from(existingByDesignId.values());
      cart.updated_at = Date.now();
      cart.is_abandoned = false;
      cart.email_sent_count = 0;
      cart.last_email_sent = null;
      await cart.save();
    } else {
      cart = new Cart({
        email: normalizedEmail,
        items: normalizedIncoming,
        created_at: Date.now(),
        updated_at: Date.now()
      });
      await cart.save();
    }

    // Return cart with designs populated from Design collection (for display)
    const populatedItems = await populateDesigns(cart.items);

    res.json({
      message: 'Cart saved successfully',
      cart: {
        _id: cart._id,
        email: cart.email,
        items: populatedItems,
        total_price: cart.total_price,
        created_at: cart.created_at
      }
    });
  } catch (error) {
    console.error('Error saving cart:', error);
    res.status(500).json({ 
      message: error.message || 'Failed to save cart' 
    });
  }
};

// Get cart by email
const getCart = async (req, res) => {
  try {
    const { email } = req.params;

    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const cart = await Cart.findOne({ 
      email: normalizedEmail, 
      is_completed: false 
    });

    if (!cart) {
      return res.status(404).json({ message: 'Cart not found' });
    }

    // Populate design from Design collection (cart stores only design ref to stay under 16MB)
    const populatedItems = await populateDesigns(cart.items);

    res.json({
      cart: {
        _id: cart._id,
        email: cart.email,
        items: populatedItems,
        total_price: cart.total_price,
        created_at: cart.created_at,
        updated_at: cart.updated_at
      }
    });
  } catch (error) {
    console.error('Error getting cart:', error);
    res.status(500).json({ 
      message: error.message || 'Failed to get cart' 
    });
  }
};

// Mark cart as completed (when order is placed)
const markCartCompleted = async (req, res) => {
  try {
    const { email, order_id } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const cart = await Cart.findOne({ 
      email: normalizedEmail, 
      is_completed: false 
    });

    if (!cart) {
      // No active cart (e.g. cart was only in frontend). Return success so checkout flow doesn't break.
      return res.json({
        message: 'No active cart to complete',
        cart: null
      });
    }

    cart.is_completed = true;
    cart.is_abandoned = false;
    if (order_id) {
      cart.order_id = order_id;
    }
    await cart.save();

    res.json({
      message: 'Cart marked as completed',
      cart: {
        _id: cart._id,
        email: cart.email,
        is_completed: cart.is_completed
      }
    });
  } catch (error) {
    console.error('Error marking cart as completed:', error);
    res.status(500).json({ 
      message: error.message || 'Failed to mark cart as completed' 
    });
  }
};

// Get abandoned carts (for cron job)
const getAbandonedCarts = async () => {
  try {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    const abandonedCarts = await Cart.find({
      is_completed: false,
      is_abandoned: false,
      created_at: { $lte: twentyFourHoursAgo },
      $or: [
        { last_email_sent: null },
        { last_email_sent: { $lte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }
      ],
      email_sent_count: { $lt: 2 } // Send maximum 2 emails
    });

    return abandonedCarts;
  } catch (error) {
    console.error('Error getting abandoned carts:', error);
    return [];
  }
};

module.exports = {
  saveCart,
  getCart,
  markCartCompleted,
  getAbandonedCarts
};


