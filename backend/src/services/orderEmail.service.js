const nodemailer = require('nodemailer');

const createTransporter = () => {
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
};

const safe = (value) => (value == null || value === '' ? 'N/A' : String(value));

const sendAdminOrderSummaryEmail = async ({ order, design }) => {
  try {
    const adminEmail = process.env.ORDEREMAILADMIN || process.env.ORDER_EMAIL_ADMIN;
    if (!adminEmail) {
      console.warn('[OrderEmail] ORDEREMAILADMIN / ORDER_EMAIL_ADMIN is not set; skipping admin order email.');
      return false;
    }
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      console.warn('[OrderEmail] SMTP is not configured; skipping admin order email.');
      return false;
    }

    const transporter = createTransporter();
    const fromName = process.env.EMAIL_FROM_NAME || 'Emerald Water';
    const fromEmail = process.env.EMAIL_FROM || process.env.SMTP_USER;
    const shipping = order?.shipping_address || {};
    const orderTypeLabel =
      order?.order_type === 'company_label' ? 'Standard bottle' : 'Custom bottle';
    const capColor = safe(design?.design_json?.capColor || '#ffffff');
    const labelPreview = order?.label_image || design?.label_image || '';
    const isStandardLabel = order?.order_type === 'company_label';

    const mailOptions = {
      from: `"${fromName}" <${fromEmail}>`,
      to: adminEmail,
      subject: `New order received: ${safe(order?.order_id)}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2937; max-width: 720px; margin: 0 auto; padding: 20px;">
          <h2 style="margin: 0 0 12px 0; color: #111827;">New Order Summary</h2>
          <div style="padding: 14px; border: 1px solid #e5e7eb; border-radius: 8px; margin-bottom: 14px;">
            <p style="margin: 4px 0;"><strong>Order ID:</strong> ${safe(order?.order_id)}</p>
            <p style="margin: 4px 0;"><strong>Order Type:</strong> ${orderTypeLabel}</p>
            <p style="margin: 4px 0;"><strong>Quantity:</strong> ${safe(order?.quantity)} bottles</p>
            <p style="margin: 4px 0;"><strong>Total Price:</strong> $${Number(order?.total_price || 0).toFixed(2)}</p>
            <p style="margin: 4px 0;"><strong>Payment Status:</strong> ${safe(order?.payment_status)}</p>
            <p style="margin: 4px 0;"><strong>Delivery Method:</strong> ${safe(order?.delivery_method)}</p>
            <p style="margin: 4px 0;">
              <strong>Cap Color:</strong>
              <span style="display: inline-flex; align-items: center; gap: 8px; margin-left: 6px;">
                <span style="display: inline-block; width: 12px; height: 12px; border-radius: 999px; border: 1px solid #d1d5db; background: ${capColor};"></span>
                <span>${capColor}</span>
              </span>
            </p>
          </div>

          <div style="padding: 14px; border: 1px solid #e5e7eb; border-radius: 8px; margin-bottom: 14px;">
            <h3 style="margin: 0 0 10px 0; color: #111827;">Label Design</h3>
            <p style="margin: 0 0 10px 0; color: #374151;">
              ${isStandardLabel ? 'Standard Emerald Water label' : 'Custom label uploaded by user'}
            </p>
            ${labelPreview
              ? `
              <div style="border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb; padding: 10px;">
                <img src="${labelPreview}" alt="Label preview" style="max-width: 100%; height: auto; border-radius: 6px; display: block;" />
              </div>
              <p style="margin: 10px 0 0 0; font-size: 12px; color: #6b7280; word-break: break-all;">
                <strong>Source:</strong> ${labelPreview}
              </p>
              `
              : `
              <p style="margin: 0; color: #6b7280;">No label image available.</p>
              `}
          </div>

          <div style="padding: 14px; border: 1px solid #e5e7eb; border-radius: 8px;">
            <h3 style="margin: 0 0 10px 0; color: #111827;">Shipping Address</h3>
            <p style="margin: 4px 0;"><strong>Name:</strong> ${safe(shipping.full_name || shipping.company_name)}</p>
            <p style="margin: 4px 0;"><strong>Email:</strong> ${safe(shipping.email)}</p>
            <p style="margin: 4px 0;"><strong>Phone:</strong> ${safe(shipping.phone)}</p>
            <p style="margin: 4px 0;"><strong>Address:</strong> ${safe(shipping.address || shipping.address1)}</p>
            <p style="margin: 4px 0;"><strong>Address 2:</strong> ${safe(shipping.address2)}</p>
            <p style="margin: 4px 0;"><strong>City:</strong> ${safe(shipping.cityName || shipping.city)}</p>
            <p style="margin: 4px 0;"><strong>State:</strong> ${safe(shipping.stateName || shipping.state)}</p>
            <p style="margin: 4px 0;"><strong>Postal Code:</strong> ${safe(shipping.postalCode || shipping.zip)}</p>
            <p style="margin: 4px 0;"><strong>Country:</strong> ${safe(shipping.countryName || shipping.country)}</p>
          </div>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    console.log(`[OrderEmail] Admin order summary sent to ${adminEmail} for ${safe(order?.order_id)}.`);
    return true;
  } catch (error) {
    console.error('[OrderEmail] Failed to send admin order summary email:', error?.message || error);
    return false;
  }
};

module.exports = {
  sendAdminOrderSummaryEmail,
};

