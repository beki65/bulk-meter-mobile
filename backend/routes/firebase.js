// routes/firebase.js
const express = require('express');
const router = express.Router();
const { getReadings, getReadingsByDMA, getStats } = require('../services/firebase');

// Get all readings (temporarily without auth for testing)
router.get('/readings', async (req, res) => {
  try {
    const { limit = 100, dmaId } = req.query;
    let readings;
    
    if (dmaId) {
      readings = await getReadingsByDMA(dmaId, parseInt(limit));
    } else {
      readings = await getReadings(parseInt(limit));
    }
    
    res.json({ success: true, readings, count: readings.length });
  } catch (error) {
    console.error('Error fetching readings:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get statistics
router.get('/stats', async (req, res) => {
  try {
    const stats = await getStats();
    res.json({ success: true, ...stats });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;