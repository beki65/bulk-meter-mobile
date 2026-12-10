// services/firebase.js
const admin = require('firebase-admin');
const path = require('path');

// Initialize Firebase Admin only if not already initialized
let db;
try {
  // Check if app already exists
  const existingApp = admin.apps.find(app => app.name === '[DEFAULT]');
  
  if (!existingApp) {
    const serviceAccount = require('../service-account-key.json');
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('✅ Firebase Admin initialized from services');
  } else {
    console.log('✅ Firebase Admin already initialized, reusing existing app');
  }
  
  db = admin.firestore();
} catch (error) {
  console.error('❌ Firebase Admin initialization failed:', error.message);
}

// Get all readings
const getReadings = async (limit = 100) => {
  try {
    const snapshot = await db.collection('readings')
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();
    
    const readings = [];
    snapshot.forEach(doc => {
      readings.push({ id: doc.id, ...doc.data() });
    });
    return readings;
  } catch (error) {
    console.error('Error getting readings:', error);
    return [];
  }
};

// Get readings by DMA
const getReadingsByDMA = async (dmaId, limit = 100) => {
  try {
    const snapshot = await db.collection('readings')
      .where('dmaId', '==', dmaId)
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();
    
    const readings = [];
    snapshot.forEach(doc => {
      readings.push({ id: doc.id, ...doc.data() });
    });
    return readings;
  } catch (error) {
    console.error('Error getting readings by DMA:', error);
    return [];
  }
};

// Get statistics
const getStats = async () => {
  try {
    const snapshot = await db.collection('readings').get();
    
    let totalReadings = 0;
    let totalVolume = 0;
    const dmaStats = {};
    
    snapshot.forEach(doc => {
      const data = doc.data();
      totalReadings++;
      totalVolume += data.meterReading || 0;
      
      const dmaId = data.dmaId || 'unknown';
      if (!dmaStats[dmaId]) {
        dmaStats[dmaId] = { count: 0, volume: 0 };
      }
      dmaStats[dmaId].count++;
      dmaStats[dmaId].volume += data.meterReading || 0;
    });
    
    return { totalReadings, totalVolume, dmaStats };
  } catch (error) {
    console.error('Error getting stats:', error);
    return { totalReadings: 0, totalVolume: 0, dmaStats: {} };
  }
};

module.exports = { getReadings, getReadingsByDMA, getStats };