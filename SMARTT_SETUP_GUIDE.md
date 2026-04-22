# SmartT Shipping API Setup Guide

## Overview
This guide explains how to set up and use the SmartT Shipping API integration for your custom bottle label e-commerce platform.

## One-Time Setup: PackageId & ProductId

### Step 1: Create Your Package (Box Type)

**API Endpoint:** `POST /api/shipping/package`

**Request Body:**
```json
{
  "PackageId": 0,
  "PackageName": "Bottle Box"
}
```

**Response:**
```json
{
  "Success": true,
  "Package": {
    "PackageID": 4521,
    "PackageTypeName": "Bottle Box",
    "IsActive": true
  }
}
```

**Save the PackageID** (e.g., 4521) to your `.env` file.

### Step 2: Create Your Product (What's Inside)

**API Endpoint:** `POST /api/shipping/product`

**Request Body:**
```json
{
  "ProductID": 0,
  "ProductName": "Custom Label Bottle",
  "IsDangerous": false,
  "IsShipToFromUSA": true
}
```

**Response:**
```json
{
  "Success": true,
  "Product": {
    "ProductID": 1123,
    "ProductName": "Custom Label Bottle",
    "IsDangerous": false,
    "IsActive": true
  }
}
```

**Save the ProductID** (e.g., 1123) to your `.env` file.

### Step 3: Verify Setup

**API Endpoint:** `GET /api/shipping/shipper-info`

This will return all your packages and products. Verify that your newly created PackageId and ProductId appear in the response.

### Step 4: Update Environment Variables

Add these to your `backend/.env` file:

```env
SMARTT_API_KEY=YOUR-API-KEY
SMARTT_API_URL=https://api.sandbox.smarttshipping.ca/api/carrierapi
SMARTT_PACKAGE_ID=4521
SMARTT_PRODUCT_ID=1123
SMARTT_TERM_ID=2
SMARTT_SHIPMENT_TYPE_ID=1
```

**Important:** 
- Use `https://api.sandbox.smarttshipping.ca` for sandbox/testing
- Use `https://api.smarttshipping.ca` for production
- Make sure your API key matches the environment (sandbox key → sandbox URL, production key → production URL)

## Field Validation Rules

The system now automatically validates all fields before making API calls:

| Field | Validation Rule |
|-------|----------------|
| **Name** | Must be a real name (not email). System checks for `@` symbol and rejects if found. |
| **Phone** | Exactly 10 digits, no dashes, no spaces. Automatically cleaned. |
| **PostalCode** | Min 5, Max 7 characters. Automatically cleaned and uppercased. |
| **countryId** | Must be 1 (Canada) or 2 (USA). Never 0. |
| **Email** | Must not be empty and must be valid email format. |
| **Weight** | Min value 1 (cannot be 0). |
| **Width** | Min value 1 (cannot be 0). |
| **Length** | Min value 1 (cannot be 0). |
| **Height** | Min value 1 (cannot be 0). |
| **City** | UPPERCASE city name if CityId = 0. |
| **State** | 2 character code (AB, ON, BC, NY, etc.) if StateId = 0. |
| **PackageId** | Must come from your account's GetShipperInfo. Uses `SMARTT_PACKAGE_ID` from .env. |
| **ProductId** | Must come from your account's GetShipperInfo. Uses `SMARTT_PRODUCT_ID` from .env. |

## How It Works

### 1. User Checkout Flow

1. **Address Autocomplete**
   - User types address → System calls `GET /api/shipping/address-autocomplete?search={query}`
   - User selects suggestion → System saves: CityId, StateId, CountryId, PostalCode, City, State

2. **Get Carrier Rates**
   - User selects "Shipping" method → System calls `POST /api/shipping/carrier-rates`
   - System automatically:
     - Validates all fields
     - Uses PackageId and ProductId from environment variables
     - Calculates weight (15kg per case, 30 bottles per case)
     - Formats phone number (10 digits)
     - Formats postal code (5-7 chars)
     - Ensures Name is not an email
   - Returns carrier options with prices and transit days

3. **User Selects Carrier**
   - User picks a carrier → System saves full carrier object with order

4. **Place Order**
   - Order saved with:
     - Customer info (validated)
     - Selected carrier
     - Package details
     - Order status: "pending"

### 2. Admin Dispatch Flow

1. **Admin Views Order**
   - Admin sees order details with carrier information

2. **Admin Clicks "Dispatch Order"**
   - System calls `POST /api/admin/orders/:id/dispatch`
   - System automatically:
     - Validates all fields again
     - Uses PackageId and ProductId from environment
     - Formats all customer data
     - Sets Fragile: true (for bottles)
     - Sets IsNotify: true (auto-emails customer)
   - Creates shipment via SmartT API

3. **After Dispatch**
   - System saves:
     - ShipmentId
     - TrackingNumber
     - TrackingUrl
     - BolPath (for printing label)
   - Order status updated to "dispatched"
   - Admin can print label and track shipment

## API Endpoints

### Setup Endpoints (One-Time)
- `GET /api/shipping/shipper-info` - Get your account's packages and products
- `POST /api/shipping/package` - Create or edit package
- `POST /api/shipping/product` - Create or edit product

### User Endpoints
- `GET /api/shipping/address-autocomplete?search={query}` - Address suggestions
- `POST /api/shipping/carrier-rates` - Get shipping rates

### Admin Endpoints
- `POST /api/admin/orders/:id/dispatch` - Dispatch order (create shipment)
- `GET /api/shipping/tracking-url?shipmentId={id}` - Get tracking URL

## Common Issues & Solutions

### Issue: "Name must be a real name, not an email address"
**Solution:** Ensure the checkout form uses `full_name` or `company_name` field, not `email` for the Name field.

### Issue: "Phone must be exactly 10 digits"
**Solution:** System automatically cleans phone numbers, but ensure the input is valid.

### Issue: "PackageId/ProductId not found"
**Solution:** 
1. Call `GET /api/shipping/shipper-info` to verify your IDs
2. Update `SMARTT_PACKAGE_ID` and `SMARTT_PRODUCT_ID` in `.env`
3. Restart your backend server

### Issue: "Weight must be at least 1"
**Solution:** System calculates weight automatically (15kg per case). If you need custom weight, ensure it's at least 1.

### Issue: "CountryId must be 1 (Canada) or 2 (USA)"
**Solution:** Ensure address autocomplete returns valid CountryId (1 or 2).

## Weight Calculation

The system automatically calculates weight based on:
- **Bottles per case:** 30
- **Weight per case:** 15kg
- **Formula:** `cases = ceil(quantity / 30)`, `totalWeight = cases * 15`

Example:
- 10 bottles → 1 case → 15kg
- 50 bottles → 2 cases → 30kg
- 100 bottles → 4 cases → 60kg

## Testing

1. **Test Package Creation:**
   ```bash
   curl -X POST http://localhost:5000/api/shipping/package \
     -H "Content-Type: application/json" \
     -d '{"PackageId": 0, "PackageName": "Bottle Box"}'
   ```

2. **Test Product Creation:**
   ```bash
   curl -X POST http://localhost:5000/api/shipping/product \
     -H "Content-Type: application/json" \
     -d '{"ProductID": 0, "ProductName": "Custom Label Bottle", "IsDangerous": false, "IsShipToFromUSA": true}'
   ```

3. **Test Get Shipper Info:**
   ```bash
   curl http://localhost:5000/api/shipping/shipper-info
   ```

## Next Steps

1. ✅ Create your Package and Product (one-time setup)
2. ✅ Add PackageId and ProductId to `.env`
3. ✅ Test address autocomplete
4. ✅ Test carrier rates
5. ✅ Test order dispatch
6. ✅ Verify tracking works

## Support

For SmartT API issues, contact: support@smarttshipping.com

For integration issues, check:
- Backend logs for validation errors
- Network tab for API request/response
- Environment variables are set correctly

