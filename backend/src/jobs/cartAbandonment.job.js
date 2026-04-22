const Cart = require('../models/Cart.model');
const { sendCartAbandonmentEmail } = require('../services/cartEmail.service');

// Run every hour to check for abandoned carts
const checkAbandonedCarts = async () => {
  try {
    console.log('[Cart Abandonment Job] Starting check for abandoned carts...');
    
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    // Find carts that:
    // 1. Are not completed
    // 2. Were created more than 24 hours ago
    // 3. Have not been sent an email in the last 24 hours (or never sent)
    // 4. Have been sent less than 2 emails
    // Note: We don't filter by is_abandoned because we want to send up to 2 emails
    const abandonedCarts = await Cart.find({
      is_completed: false,
      created_at: { $lte: twentyFourHoursAgo },
      $or: [
        { last_email_sent: null },
        { last_email_sent: { $lte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }
      ],
      email_sent_count: { $lt: 2 }
    });

    console.log(`[Cart Abandonment Job] Found ${abandonedCarts.length} abandoned carts`);

    let emailsSent = 0;
    let emailsFailed = 0;

    for (const cart of abandonedCarts) {
      try {
        // Send email
        const emailSent = await sendCartAbandonmentEmail(
          cart.email,
          cart.items,
          cart.total_price
        );

        if (emailSent) {
          // Update cart with email sent info
          cart.last_email_sent = new Date();
          cart.email_sent_count = (cart.email_sent_count || 0) + 1;
          cart.is_abandoned = true; // Mark as abandoned after first email
          await cart.save();
          emailsSent++;
          console.log(`[Cart Abandonment Job] Email sent to ${cart.email} (${cart.email_sent_count}/2)`);
        } else {
          emailsFailed++;
          console.error(`[Cart Abandonment Job] Failed to send email to ${cart.email}`);
        }
      } catch (error) {
        emailsFailed++;
        console.error(`[Cart Abandonment Job] Error processing cart ${cart._id}:`, error);
      }
    }

    console.log(`[Cart Abandonment Job] Completed: ${emailsSent} emails sent, ${emailsFailed} failed`);
    return { emailsSent, emailsFailed, totalCarts: abandonedCarts.length };
  } catch (error) {
    console.error('[Cart Abandonment Job] Error:', error);
    return { emailsSent: 0, emailsFailed: 0, totalCarts: 0, error: error.message };
  }
};

module.exports = {
  checkAbandonedCarts
};


