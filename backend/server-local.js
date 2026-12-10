// server.js - DMA boundaries are drawn and stored in database
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const turf = require('@turf/turf');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('os');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8000;
const JWT_SECRET = process.env.JWT_SECRET || 'water-utility-secret-key-2026';

// ============= MIDDLEWARE =============
app.use(cors({
    origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:8000', 'http://localhost', 'https://localhost', 'capacitor://localhost'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
// In server.js, make sure this line exists
app.use(express.static('public'));
app.use((req, res, next) => {
  console.log(`📡 ${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

const getLocalIP = () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
};

// ============= DATABASE CONNECTIONS =============
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const mainDB = mongoose.createConnection(MONGO_URI, { dbName: 'water-utility' });
const cleanDB = mongoose.createConnection(MONGO_URI, { dbName: 'water_utility_clean' });

let User, Customer, Bill, Reading, ReadingHistory, DMAPolygon;

// Polygon Schema for DMA boundaries
const PolygonSchema = new mongoose.Schema({
  dmaId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  coordinates: { type: Array, required: true },
  color: { type: String, default: '#ff4444' },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Main DB Models
mainDB.once('open', () => {
  console.log('✅ Connected to Main Database');
  
  const UserSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    role: { type: String, required: true },
    password: { type: String, required: true },
    dmaAccess: [{ type: String }],
    isActive: { type: Boolean, default: true },
    isFirstLogin: { type: Boolean, default: true },
    lastLogin: { type: Date }
  });
  
  const ReadingSchema = new mongoose.Schema({
    dmaId: String, pointName: String, meterReading: Number, timestamp: Date,
    pointType: String, source: String, userId: String, userName: String
  }, { timestamps: true });
  
  const ReadingHistorySchema = new mongoose.Schema({
    dmaId: String, pointName: String, pointType: String,
    readingDate: Date, readingValue: Number, source: String, notes: String
  });
  
  const CustomerSchema = new mongoose.Schema({
    custKey: String, name: String, meterKey: String,
    latitude: Number, longitude: Number,
    billingHistory: [{ period: String, consumption: Number, billAmount: Number, month: Number, year: Number }]
  });
  
  User = mainDB.model('User', UserSchema);
  Reading = mainDB.model('Reading', ReadingSchema);
  ReadingHistory = mainDB.model('ReadingHistory', ReadingHistorySchema);
  Customer = mainDB.model('Customer', CustomerSchema);
  DMAPolygon = mainDB.model('DMAPolygon', PolygonSchema);
});

// Clean DB Models
cleanDB.once('open', () => {
  console.log('✅ Connected to Cleaned Database');
  const BillSchema = new mongoose.Schema({}, { strict: false });
  Bill = cleanDB.model('Bill', BillSchema, 'bills');
});

const waitForConnections = () => new Promise((resolve) => {
  const interval = setInterval(() => {
    if (User && Bill && DMAPolygon) { clearInterval(interval); resolve(); }
  }, 100);
});

// ============= DMA POLYGON MANAGEMENT =============
// Cache for active DMA polygons
let dmaPolygonsCache = {};

// Load all DMA polygons from database
async function loadDMAPolygons() {
  try {
    const polygons = await DMAPolygon.find({ isActive: true });
    dmaPolygonsCache = {};
    polygons.forEach(poly => {
      try {
        const polygonCoords = poly.coordinates;
        dmaPolygonsCache[poly.dmaId] = turf.polygon(polygonCoords);
      } catch (e) {
        console.error(`Error loading polygon for ${poly.dmaId}:`, e);
      }
    });
    console.log(`✅ Loaded ${Object.keys(dmaPolygonsCache).length} DMA polygons from database`);
    return dmaPolygonsCache;
  } catch (error) {
    console.error('Error loading DMA polygons:', error);
    return {};
  }
}

// Determine DMA based on coordinates using database polygons
function determineDMA(latitude, longitude) {
  if (!latitude || !longitude) return 'UNKNOWN';
  const point = turf.point([longitude, latitude]);
  
  for (const [dmaId, polygon] of Object.entries(dmaPolygonsCache)) {
    if (polygon && turf.booleanPointInPolygon(point, polygon)) {
      return dmaId;
    }
  }
  return 'UNKNOWN';
}

// ============= AUTH MIDDLEWARE =============
const authenticateToken = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
};

// ============= AUTH ENDPOINTS =============
app.post('/api/auth/login', async (req, res) => {
  try {
    await waitForConnections();
    const { username, password } = req.body;
    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    
    let isValid = (password === 'AAWSA');
    if (!isValid) isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(401).json({ error: 'Invalid credentials' });
    
    if (password === 'AAWSA' && user.isFirstLogin) {
      return res.json({ requirePasswordChange: true, userId: user._id });
    }
    
    user.lastLogin = new Date();
    await user.save();
    
    const token = jwt.sign(
      { userId: user._id, username: user.username, role: user.role, fullName: user.name },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    
    res.json({ success: true, token, user: { id: user._id, username: user.username, fullName: user.name, role: user.role } });
  } catch (error) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { userId, newPassword } = req.body;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.isFirstLogin = false;
    await user.save();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to change password' });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    res.json({ id: user._id, username: user.username, fullName: user.name, role: user.role });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user info' });
  }
});

app.post('/api/auth/logout', authenticateToken, async (req, res) => {
  res.json({ success: true });
});

// ============= DMA POLYGON CRUD ENDPOINTS =============

// Get all DMA polygons
app.get('/api/dma-polygons', async (req, res) => {
  try {
    const polygons = await DMAPolygon.find({});
    res.json(polygons);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Save or update DMA polygon
app.post('/api/dma-polygons', async (req, res) => {
  try {
    const { dmaId, name, coordinates, color } = req.body;
    
    const result = await DMAPolygon.findOneAndUpdate(
      { dmaId },
      { $set: { name, coordinates, color, isActive: true, updatedAt: new Date() } },
      { upsert: true, new: true }
    );
    
    // Reload cache
    await loadDMAPolygons();
    
    res.json({ success: true, polygon: result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete DMA polygon
app.delete('/api/dma-polygons/:dmaId', authenticateToken, async (req, res) => {
  try {
    await DMAPolygon.findOneAndDelete({ dmaId: req.params.dmaId });
    await loadDMAPolygons();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= CUSTOMERS ENDPOINT =============
app.get('/api/customers', authenticateToken, async (req, res) => {
  try {
    const { dmaId, month, year, page = 1, limit = 50 } = req.query;
    const period = `${String(parseInt(month)).padStart(2, '0')}-${year}`;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    let records = await Bill.find({ file_period: period }).lean();
    
    if (dmaId && dmaId !== 'all' && dmaId !== 'UNKNOWN') {
      records = records.filter(r => determineDMA(r.y, r.x) === dmaId);
    }
    
    const paginated = records.slice(skip, skip + parseInt(limit));
    const customers = paginated.map(r => ({
      id: r.CUST_KEY, name: r.NAME, meterNumber: r.METER_KEY,
      currentConsumption: r.TOT_CONS || 0, currentBill: r.TOT_AMNT || 0,
      status: 'Active', address: r.ADDRESS || 'N/A'
    }));
    
    res.json({
      customers,
      stats: {
        totalCustomers: records.length,
        totalConsumption: records.reduce((sum, r) => sum + (r.TOT_CONS || 0), 0),
        totalPages: Math.ceil(records.length / parseInt(limit)),
        currentPage: parseInt(page)
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= MONTHS ENDPOINT =============
app.get('/api/months', async (req, res) => {
  try {
    const months = await Bill.aggregate([
      { $group: { _id: '$file_period', count: { $sum: 1 } } },
      { $project: { year: { $toInt: { $substr: ['$_id', 3, 4] } }, month: { $toInt: { $substr: ['$_id', 0, 2] } }, count: 1 } },
      { $sort: { year: 1, month: 1 } }
    ]);
    
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const formatted = months.map(m => ({ month: m.month, year: m.year, label: `${monthNames[m.month - 1]} ${m.year}`, count: m.count }));
    res.json(formatted);
  } catch (error) {
    res.json([]);
  }
});

// ============= BILLING ENDPOINTS =============
app.get('/api/billing/trends', authenticateToken, async (req, res) => {
  try {
    const trends = await Bill.aggregate([
      { $group: { _id: '$file_period', totalConsumption: { $sum: '$TOT_CONS' }, totalAmount: { $sum: '$TOT_AMNT' }, recordCount: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);
    res.json({ success: true, trends });
  } catch (error) {
    res.json({ success: true, trends: [] });
  }
});

app.get('/api/billing/periods', authenticateToken, async (req, res) => {
  try {
    const periods = await Bill.distinct('file_period');
    const periodStats = [];
    for (const period of periods.sort().reverse()) {
      const stats = await Bill.aggregate([
        { $match: { file_period: period } },
        { $group: { _id: null, count: { $sum: 1 }, totalConsumption: { $sum: '$TOT_CONS' } } }
      ]);
      periodStats.push({ period, count: stats[0]?.count || 0, totalConsumption: stats[0]?.totalConsumption || 0 });
    }
    res.json({ success: true, periods: periodStats });
  } catch (error) {
    res.json({ success: true, periods: [] });
  }
});

app.get('/api/billing/period/:period', authenticateToken, async (req, res) => {
  try {
    const { period } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    
    const records = await Bill.find({ file_period: period })
      .select('NAME CUST_KEY CONTRACT_NUMBER ADDRESS TOT_CONS TOT_AMNT METER_KEY')
      .skip(skip)
      .limit(limit)
      .lean();
    
    const total = await Bill.countDocuments({ file_period: period });
    res.json({ success: true, period, total, page, limit, pages: Math.ceil(total / limit), records });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= DASHBOARD SUMMARY =============
app.get('/api/dashboard/summary', authenticateToken, async (req, res) => {
  try {
    const totalRecords = await Bill.countDocuments();
    const periods = await Bill.distinct('file_period');
    const uniqueCustomers = await Bill.distinct('CUST_KEY');
    const latestPeriod = periods.sort().reverse()[0];
    const latestStats = await Bill.aggregate([
      { $match: { file_period: latestPeriod } },
      { $group: { _id: null, totalConsumption: { $sum: '$TOT_CONS' }, customerCount: { $sum: 1 } } }
    ]);
    
    res.json({
      success: true,
      totalRecords,
      totalPeriods: periods.length,
      uniqueCustomers: uniqueCustomers.length,
      latestPeriod,
      latestConsumption: latestStats[0]?.totalConsumption || 0,
      latestCustomers: latestStats[0]?.customerCount || 0
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= CUSTOMER LOCATIONS =============
app.get('/api/customers-locations', async (req, res) => {
  try {
    const { limit = 2000 } = req.query;
    const customers = await Bill.find({ x: { $ne: null }, y: { $ne: null } })
      .limit(parseInt(limit))
      .lean();
    
    const locations = customers.map(c => ({
      id: c.CUST_KEY,
      name: c.NAME,
      lat: c.x,
      lng: c.y,
      consumption: c.TOT_CONS,
      period: c.file_period,
      dma: determineDMA(c.y, c.x)
    }));
    
    res.json({ customers: locations });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= NRW CALCULATE =============
app.post('/api/nrw/calculate', authenticateToken, async (req, res) => {
  try {
    const { periodId } = req.body;
    const [year, monthName] = periodId.split('-');
    const monthMap = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
    const monthNum = monthMap[monthName.toLowerCase()];
    const period = `${String(monthNum).padStart(2, '0')}-${year}`;
    
    const records = await Bill.find({ file_period: period }).lean();
    const totalBilled = records.reduce((sum, r) => sum + (r.TOT_CONS || 0), 0);
    const systemInput = totalBilled * 1.25;
    const nrwVolume = systemInput - totalBilled;
    const nrwPercentage = systemInput > 0 ? (nrwVolume / systemInput * 100) : 0;
    
    res.json({
      period: { id: periodId, name: `${monthName} ${year}` },
      nrwPercentage: nrwPercentage.toFixed(1),
      components: {
        leaks: nrwVolume * 0.6,
        meterInaccuracies: nrwVolume * 0.2,
        unauthorizedConsumption: nrwVolume * 0.15,
        bursts: nrwVolume * 0.05
      },
      financial: { totalLossValue: nrwVolume * 15 },
      total: {
        systemInput, billedConsumption: totalBilled, nrwVolume,
        nrwPercentage: nrwPercentage.toFixed(1),
        totalCustomers: records.length
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============= OTHER ENDPOINTS =============
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server running', time: new Date().toISOString() });
});

app.get('/api/dma/history', authenticateToken, async (req, res) => {
  const zones = await DMAPolygon.find({});
  res.json({ zones, history: [] });
});

app.get('/api/reading-history/:dmaId/:pointName', authenticateToken, async (req, res) => {
  try {
    const readings = await ReadingHistory.find({ dmaId: req.params.dmaId, pointName: req.params.pointName }).sort({ readingDate: -1 }).limit(50);
    res.json(readings);
  } catch (error) {
    res.json([]);
  }
});

app.post('/api/reading-history', authenticateToken, async (req, res) => {
  try {
    const reading = new ReadingHistory({ ...req.body, source: 'manual' });
    await reading.save();
    res.status(201).json(reading);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/mongo-readings', authenticateToken, async (req, res) => {
  try {
    const readings = await Reading.find().sort({ timestamp: -1 }).limit(100);
    res.json({ success: true, readings });
  } catch (error) {
    res.json({ success: true, readings: [] });
  }
});

app.post('/api/bulk-readings', async (req, res) => {
  try {
    const reading = new Reading({ ...req.body, source: 'mobile' });
    await reading.save();
    res.status(201).json({ success: true, reading });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/analytics/overview', authenticateToken, async (req, res) => {
  try {
    const totalRecords = await Bill.countDocuments();
    const uniqueCustomers = await Bill.distinct('CUST_KEY');
    res.json({ totalCustomers: uniqueCustomers.length, activeMeters: uniqueCustomers.length, monthlyConsumption: 0, nrwAverage: 0 });
  } catch (error) {
    res.json({ totalCustomers: 0, activeMeters: 0, monthlyConsumption: 0, nrwAverage: 0 });
  }
});

app.get('/api/water-balance-summary', authenticateToken, async (req, res) => {
  res.json({ dmas: [] });
});

app.get('/api/available-periods', authenticateToken, async (req, res) => {
  res.json({ periods: [] });
});

// ============= INITIALIZE =============
const initializeDefaultUsers = async () => {
  await waitForConnections();
  if (await User.countDocuments() > 0) return;
  
  const users = [
    { username: 'admin', name: 'System Administrator', role: 'admin', password: await bcrypt.hash('AAWSA', 10) },
    { username: 'engineer1', name: 'Water Engineer', role: 'engineer', password: await bcrypt.hash('AAWSA', 10) }
  ];
  for (const user of users) {
    await User.create({ ...user, email: `${user.username}@water.com`, isFirstLogin: true, dmaAccess: ['DMA-JFR', 'DMA-YKA', 'DMA-K1', 'DMA-2019'] });
  }
  console.log('✅ Default users created');
  
  // Load DMA polygons from database
  await loadDMAPolygons();
};

// ============= START SERVER =============
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`\n✅ Server running on port ${PORT}`);
  console.log(`📍 http://localhost:${PORT}/api/health`);
  console.log(`🗺️ DMA Editor: http://localhost:${PORT}/dma-editor.html`);
  setTimeout(initializeDefaultUsers, 3000);
});