const express = require('express');
const router = express.Router();
const { saveCart, getCart, markCartCompleted } = require('../controllers/cart.controller');

router.post('/save', saveCart);
router.get('/:email', getCart);
router.post('/complete', markCartCompleted);

module.exports = router;














