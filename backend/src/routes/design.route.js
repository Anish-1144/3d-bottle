const express = require('express');
const router = express.Router();
const { saveDesign, getAllDesigns, getCompanyStandardDesign, getDesign, deleteDesign, uploadImages } = require('../controllers/design.controller');

router.post('/', saveDesign);
router.get('/', getAllDesigns);
router.get('/company-standard', getCompanyStandardDesign);
router.get('/:id', getDesign);
router.delete('/:id', deleteDesign);
router.put('/:id/upload-images', uploadImages);

module.exports = router;

