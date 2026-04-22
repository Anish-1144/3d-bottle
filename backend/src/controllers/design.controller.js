const Design = require('../models/Design.model');
const { uploadDesignImages, deleteFromS3 } = require('../services/s3.service');

function backendVerboseLog(...args) {
  const on =
    process.env.BACKEND_VERBOSE_LOGS === 'true' ||
    process.env.BACKEND_VERBOSE_LOGS === '1' ||
    process.env.SHIPPING_DEBUG_LOGS === 'true' ||
    process.env.SHIPPING_DEBUG_LOGS === '1';
  if (on) console.log(...args);
}

// Create or update design
const saveDesign = async (req, res) => {
  try {
    const { design_json, label_image, print_pdf, bottle_snapshot, is_draft, design_id } = req.body;

    // Upload to S3 when user saves design (e.g. on Add to cart) — images stored in DB as S3 URLs
    const hasBase64Images =
      (label_image && label_image.startsWith('data:')) ||
      (print_pdf && print_pdf.startsWith('data:')) ||
      (bottle_snapshot && bottle_snapshot.startsWith('data:'));

    let imageUrls = {};
    if (hasBase64Images) {
      try {
        console.log('[SaveDesign] Uploading images to S3...');
        const uploaded = await uploadDesignImages({
          label_image: label_image || undefined,
          print_pdf: print_pdf || undefined,
          bottle_snapshot: bottle_snapshot || undefined,
        });
        imageUrls = { ...uploaded };
        backendVerboseLog('[SaveDesign] S3 upload done. label_image:', !!imageUrls.label_image, 'print_pdf:', !!imageUrls.print_pdf, 'bottle_snapshot:', !!imageUrls.bottle_snapshot);
      } catch (uploadError) {
        console.error('[SaveDesign] S3 upload failed:', uploadError);
        return res.status(500).json({ message: 'Failed to upload design images to storage.', error: uploadError.message });
      }
    } else {
      imageUrls = {
        ...(label_image && { label_image }),
        ...(print_pdf && { print_pdf }),
        ...(bottle_snapshot && { bottle_snapshot }),
      };
    }

    if (design_id) {
      // Get existing design to delete old S3 files if needed
      const existingDesign = await Design.findById(design_id).maxTimeMS(15000);
      
      // Update existing design - only update images if they are S3 URLs
      const updateData = {
        design_json,
        is_draft,
        ...imageUrls, // Only include if images are S3 URLs
      };

      const design = await Design.findByIdAndUpdate(
        design_id,
        updateData,
        { new: true, maxTimeMS: 15000 }
      );

      if (!design) {
        return res.status(404).json({ message: 'Design not found' });
      }

      // Delete old S3 files if they were replaced with new uploads
      if (existingDesign) {
        if (existingDesign.label_image && imageUrls.label_image && 
            existingDesign.label_image !== imageUrls.label_image &&
            existingDesign.label_image.startsWith('http')) {
          await deleteFromS3(existingDesign.label_image);
        }
        if (existingDesign.print_pdf && imageUrls.print_pdf && 
            existingDesign.print_pdf !== imageUrls.print_pdf &&
            existingDesign.print_pdf.startsWith('http')) {
          await deleteFromS3(existingDesign.print_pdf);
        }
        if (existingDesign.bottle_snapshot && imageUrls.bottle_snapshot &&
            existingDesign.bottle_snapshot !== imageUrls.bottle_snapshot &&
            existingDesign.bottle_snapshot.startsWith('http')) {
          await deleteFromS3(existingDesign.bottle_snapshot);
        }
      }

      return res.json(design);
    } else {
      const design = new Design({
        design_json,
        ...imageUrls,
        is_draft: is_draft || false
      });
      await design.save();
      res.status(201).json(design);
    }
  } catch (error) {
    console.error('Error saving design:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get all designs
const getAllDesigns = async (req, res) => {
  try {
    // Use allowDiskUse to handle large sorts, and limit results for performance
    // Add maxTimeMS to prevent queries from hanging indefinitely
    const designs = await Design.find()
      .sort({ createdAt: -1 })
      .allowDiskUse(true)
      .limit(1000) // Limit to prevent memory issues
      .maxTimeMS(25000); // Timeout after 25 seconds
    
    res.json(designs);
  } catch (error) {
    console.error('Error fetching designs:', error);
    
    // Provide more specific error messages
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({ 
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true
      });
    }
    
    res.status(500).json({ message: error.message });
  }
};

/** Single canonical design used for “order with our label” (no custom artwork). */
const getCompanyStandardDesign = async (req, res) => {
  try {
    let design = await Design.findOne({ 'design_json.isCompanyStandard': true }).maxTimeMS(15000);
    if (!design) {
      design = new Design({
        design_json: {
          isCompanyStandard: true,
          orderType: 'company_label',
          capColor: '#ffffff',
        },
        is_draft: false,
      });
      await design.save();
      console.log('[CompanyStandard] Created template design:', design._id);
    }
    res.json(design);
  } catch (error) {
    console.error('[CompanyStandard] Error:', error);
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true,
      });
    }
    res.status(500).json({ message: error.message });
  }
};

// Get single design
const getDesign = async (req, res) => {
  try {
    const design = await Design.findById(req.params.id).maxTimeMS(15000);

    if (!design) {
      return res.status(404).json({ message: 'Design not found' });
    }

    res.json(design);
  } catch (error) {
    if (error.name === 'MongoNetworkTimeoutError' || error.name === 'MongoServerSelectionError') {
      return res.status(503).json({ 
        message: 'Database connection timeout. Please try again later.',
        error: 'Service Unavailable',
        retry: true
      });
    }
    res.status(500).json({ message: error.message });
  }
};

// Delete design
const deleteDesign = async (req, res) => {
  try {
    const design = await Design.findById(req.params.id);

    if (!design) {
      return res.status(404).json({ message: 'Design not found' });
    }

    if (design.design_json && design.design_json.isCompanyStandard) {
      return res.status(400).json({ message: 'Cannot delete the company standard label template.' });
    }

    // Delete images from S3
    if (design.label_image) {
      await deleteFromS3(design.label_image);
    }
    if (design.print_pdf) {
      await deleteFromS3(design.print_pdf);
    }
    if (design.bottle_snapshot) {
      await deleteFromS3(design.bottle_snapshot);
    }

    // Delete from database
    await Design.findByIdAndDelete(req.params.id);

    res.json({ message: 'Design deleted successfully' });
  } catch (error) {
    console.error('Error deleting design:', error);
    res.status(500).json({ message: error.message });
  }
};

// Upload images to S3 for a design (called after payment succeeds)
const uploadImages = async (req, res) => {
  try {
    const { id } = req.params;
    const { label_image, print_pdf, bottle_snapshot } = req.body;

    const design = await Design.findById(id).maxTimeMS(15000);
    if (!design) {
      return res.status(404).json({ message: 'Design not found' });
    }

    const hasBase64Images =
      (label_image && label_image.startsWith('data:')) ||
      (print_pdf && print_pdf.startsWith('data:')) ||
      (bottle_snapshot && bottle_snapshot.startsWith('data:'));

    if (!hasBase64Images) {
      return res.status(400).json({ message: 'No base64 images provided for upload.' });
    }

    backendVerboseLog('[UploadImages] Uploading images to S3 for design:', id);
    const uploaded = await uploadDesignImages({
      label_image: label_image || undefined,
      print_pdf: print_pdf || undefined,
      bottle_snapshot: bottle_snapshot || undefined,
    });

    // Delete old S3 files if they existed
    if (design.label_image && design.label_image.startsWith('http') && uploaded.label_image) {
      await deleteFromS3(design.label_image);
    }
    if (design.print_pdf && design.print_pdf.startsWith('http') && uploaded.print_pdf) {
      await deleteFromS3(design.print_pdf);
    }
    if (design.bottle_snapshot && design.bottle_snapshot.startsWith('http') && uploaded.bottle_snapshot) {
      await deleteFromS3(design.bottle_snapshot);
    }

    const updatedDesign = await Design.findByIdAndUpdate(
      id,
      { ...uploaded },
      { new: true, maxTimeMS: 15000 }
    );

    backendVerboseLog('[UploadImages] S3 upload complete for design:', id);
    res.json(updatedDesign);
  } catch (error) {
    console.error('[UploadImages] Error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { saveDesign, getAllDesigns, getCompanyStandardDesign, getDesign, deleteDesign, uploadImages };

