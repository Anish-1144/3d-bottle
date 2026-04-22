const nodemailer = require('nodemailer');

// Create email transporter (reuse from auth controller)
const createTransporter = () => {
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: port,
    secure: secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    },
    tls: {
      rejectUnauthorized: false
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000
  });
};

// Send cart abandonment email
const sendCartAbandonmentEmail = async (email, cartItems, totalPrice) => {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      console.error('SMTP not configured, cannot send cart abandonment email');
      return false;
    }

    const transporter = createTransporter();
    const fromName = process.env.EMAIL_FROM_NAME || 'Emerald Water';
    const fromEmail = process.env.EMAIL_FROM || process.env.SMTP_USER;
    const siteUrl = process.env.FRONTEND_URL || 'https://design.emeraldwater.ca';

    // Calculate total items
    const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);

    const mailOptions = {
      from: `"${fromName}" <${fromEmail}>`,
      to: email,
      subject: 'You Have Items Waiting in Your Cart! 🛒',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Complete Your Order</title>
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #4DB64F; padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
            <h1 style="color: white; margin: 0;">Emerald Water</h1>
          </div>
          
          <div style="background-color: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px;">
            <h2 style="color: #4DB64F; margin-top: 0;">Don't Forget Your Order!</h2>
            
            <p>Hello,</p>
            
            <p>We noticed you added items to your cart but haven't completed your order yet. Your custom water bottle design is waiting for you!</p>
            
            <div style="background-color: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #4DB64F;">
              <h3 style="margin-top: 0; color: #333;">Order Summary</h3>
              <p style="margin: 10px 0;"><strong>Total Items:</strong> ${totalItems} ${totalItems === 1 ? 'bottle' : 'bottles'}</p>
              <p style="margin: 10px 0;"><strong>Total Price:</strong> $${totalPrice.toFixed(2)}</p>
            </div>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${siteUrl}/cart" 
                 style="display: inline-block; background-color: #4DB64F; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; font-size: 16px;">
                Complete Your Order
              </a>
            </div>
            
            <p style="color: #666; font-size: 14px;">
              This offer is valid for a limited time. Complete your order now to secure your custom water bottle design!
            </p>
            
            <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
            
            <p style="color: #666; font-size: 12px; margin-bottom: 0;">
              If you have any questions, please don't hesitate to contact us.<br>
              © ${new Date().getFullYear()} Emerald Water. All rights reserved.
            </p>
          </div>
        </body>
        </html>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`Cart abandonment email sent to ${email}`);
    return true;
  } catch (error) {
    console.error(`Error sending cart abandonment email to ${email}:`, error);
    return false;
  }
};

module.exports = {
  sendCartAbandonmentEmail
};














