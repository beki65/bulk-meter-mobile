// server.js – Firestore-only backend (no MongoDB)
const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 8000;

// ============= FIREBASE ADMIN =============
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

// ============= MIDDLEWARE =============
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use((req, res, next) => {
  console.log(`📡 ${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

// ============= DMA POLYGON CACHE =============
let dmaPolygons = {}; // { dmaId: outerRing }

async function loadPolygons() {
  try {
    const snap = await db.collection('dmaPolygons').where('isActive', '==', true).get();
    dmaPolygons = {};
    snap.forEach(doc => {
      const p = doc.data();
      if (p.coordinates && p.coordinates[0]) {
        dmaPolygons[p.dmaId] = p.coordinates[0]; // outer ring only
      }
    });
    console.log(`Loaded ${Object.keys(dmaPolygons).length} DMA polygons`);
  } catch (e) {
    console.error('Error loading polygons:', e.message);
  }
}
loadPolygons();
setInterval(loadPolygons, 5 * 60 * 1000); // refresh every 5 minutes

function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (((yi > lat) !== (yj > lat)) &&
        (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function determineDMA(lat, lng) {
  if (lat == null || lng == null) return 'UNKNOWN';
  for (const [dmaId, ring] of Object.entries(dmaPolygons)) {
    if (pointInRing(lng, lat, ring)) return dmaId;
  }
  return 'UNKNOWN';
}

// ============= AUTH MIDDLEWARE =============
async function authenticateToken(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Token required' });

  try {
    req.user = await admin.auth().verifyIdToken(token);
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid token' });
  }
}

// ============= HEALTH =============
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server running', time: new Date().toISOString() });
});

// ============= AUTH ME =============
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const userDoc = await db.collection('users').doc(req.user.uid).get();
    const userData = userDoc.exists ? userDoc.data() : {};

    res.json({
      id: req.user.uid,
      username: req.user.email,
      fullName: userData.name || req.user.name || 'User',
      role: userData.role || 'engineer',
      dmaAccess: userData.dmaAccess || []
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= DMA POLYGONS =============
app.get('/api/dma-polygons', async (req, res) => {
  try {
    const snap = await db.collection('dmaPolygons').get();
    const polygons = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json(polygons);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= CUSTOMERS =============
app.get('/api/customers', authenticateToken, async (req, res) => {
  try {
    const { dmaId, month, year, page = 1, limit = 50 } = req.query;
    const period = `${String(parseInt(month)).padStart(2, '0')}-${year}`;

    const snap = await db.collection('bills').where('file_period', '==', period).get();
    const records = [];
    snap.forEach(doc => {
      const r = doc.data();
      const dma = determineDMA(r.y, r.x);
      if (dmaId && dmaId !== 'all' && dma !== dmaId) return;
      records.push({ ...r, dma });
    });

    const start = (parseInt(page) - 1) * parseInt(limit);
    const customers = records.slice(start, start + parseInt(limit)).map(r => ({
      id: r.CUST_KEY, name: r.NAME, meterNumber: r.METER_KEY,
      currentConsumption: r.TOT_CONS || 0,
      currentBill: r.TOT_AMNT || 0,
      status: 'Active', address: r.ADDRESS || 'N/A'
    }));

    res.json({
      customers,
      stats: {
        totalCustomers: records.length,
        totalConsumption: records.reduce((s, r) => s + (r.TOT_CONS || 0), 0),
        totalPages: Math.ceil(records.length / parseInt(limit)),
        currentPage: parseInt(page)
      }
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ============= MONTHS =============
app.get('/api/months', async (req, res) => {
  try {
    const snap = await db.collection('bills').select('file_period').get();
    const counts = {};

    snap.forEach(doc => {
      const p = doc.get('file_period');
      if (p) counts[p] = (counts[p] || 0) + 1;
    });

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];

    const formatted = Object.entries(counts).map(([p, count]) => {
      const [mm, yyyy] = p.split('-');
      return {
        month: parseInt(mm),
        year: parseInt(yyyy),
        label: `${monthNames[parseInt(mm) - 1]} ${yyyy}`,
        count
      };
    }).sort((a, b) => a.year - b.year || a.month - b.month);

    res.json(formatted);
  } catch (e) {
    res.json([]);
  }
});

// ============= BILLING TRENDS =============
app.get('/api/billing/trends', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('bills').select('file_period', 'TOT_CONS', 'TOT_AMNT').get();
    const trends = {};

    snap.forEach(doc => {
      const d = doc.data();
      const p = d.file_period;
      if (!p) return;
      if (!trends[p]) trends[p] = { _id: p, totalConsumption: 0, totalAmount: 0, recordCount: 0 };
      trends[p].totalConsumption += d.TOT_CONS || 0;
      trends[p].totalAmount += d.TOT_AMNT || 0;
      trends[p].recordCount += 1;
    });

    const sorted = Object.values(trends).sort((a, b) => a._id.localeCompare(b._id));
    res.json({ success: true, trends: sorted });
  } catch (e) {
    res.json({ success: true, trends: [] });
  }
});

// ============= BILLING PERIODS =============
app.get('/api/billing/periods', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('bills').select('file_period', 'TOT_CONS').get();
    const stats = {};

    snap.forEach(doc => {
      const d = doc.data();
      const p = d.file_period;
      if (!p) return;
      if (!stats[p]) stats[p] = { period: p, count: 0, totalConsumption: 0 };
      stats[p].count += 1;
      stats[p].totalConsumption += d.TOT_CONS || 0;
    });

    const periods = Object.values(stats).sort((a, b) => b.period.localeCompare(a.period));
    res.json({ success: true, periods });
  } catch (e) {
    res.json({ success: true, periods: [] });
  }
});

// ============= BILLING PERIOD DETAIL =============
app.get('/api/billing/period/:period', authenticateToken, async (req, res) => {
  try {
    const { period } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const snap = await db.collection('bills').where('file_period', '==', period).get();
    const allRecords = snap.docs.map(d => d.data());
    const paginated = allRecords.slice(skip, skip + limit);

    res.json({
      success: true, period, total: allRecords.length, page, limit,
      pages: Math.ceil(allRecords.length / limit),
      records: paginated
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= DASHBOARD SUMMARY =============
app.get('/api/dashboard/summary', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('bills').select('file_period', 'CUST_KEY', 'TOT_CONS').get();
    const periods = new Set();
    const customers = new Set();
    let totalConsumption = 0;

    snap.forEach(doc => {
      const d = doc.data();
      if (d.file_period) periods.add(d.file_period);
      if (d.CUST_KEY) customers.add(d.CUST_KEY);
      totalConsumption += d.TOT_CONS || 0;
    });

    const latestPeriod = [...periods].sort().reverse()[0] || null;

    res.json({
      success: true,
      totalRecords: snap.size,
      totalPeriods: periods.size,
      uniqueCustomers: customers.size,
      latestPeriod,
      latestConsumption: totalConsumption,
      latestCustomers: customers.size
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= CUSTOMER LOCATIONS =============
app.get('/api/customers-locations', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 2000;
    const snap = await db.collection('bills').limit(limit).get();

    const locations = [];
    snap.forEach(doc => {
      const c = doc.data();
      if (c.x && c.y) {
        locations.push({
          id: c.CUST_KEY, name: c.NAME, lat: c.x, lng: c.y,
          consumption: c.TOT_CONS, period: c.file_period,
          dma: determineDMA(c.y, c.x)
        });
      }
    });

    res.json({ customers: locations });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= NRW CALCULATE =============
app.post('/api/nrw/calculate', authenticateToken, async (req, res) => {
  try {
    const { periodId } = req.body;
    const [year, monthName] = periodId.split('-');
    const monthMap = {
      january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
      july: 7, august: 8, september: 9, october: 10, november: 11, december: 12
    };
    const monthNum = monthMap[monthName?.toLowerCase()];
    const period = monthNum ? `${String(monthNum).padStart(2, '0')}-${year}` : periodId;

    const snap = await db.collection('bills').where('file_period', '==', period).get();
    let totalBilled = 0;
    snap.forEach(doc => totalBilled += doc.data().TOT_CONS || 0);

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
        nrwPercentage: nrwPercentage.toFixed(1), totalCustomers: snap.size
      }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= DMA HISTORY =============
app.get('/api/dma/history', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('dmaPolygons').get();
    const zones = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ zones, history: [] });
  } catch (e) {
    res.json({ zones: [], history: [] });
  }
});

// ============= READING HISTORY =============
app.get('/api/reading-history/:dmaId/:pointName', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('readings')
      .where('dmaId', '==', req.params.dmaId)
      .where('pointName', '==', req.params.pointName)
      .orderBy('timestamp', 'desc')
      .limit(50)
      .get();

    const readings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json(readings);
  } catch (e) {
    res.json([]);
  }
});

// ============= MANUAL READING HISTORY =============
app.post('/api/reading-history', authenticateToken, async (req, res) => {
  try {
    const docRef = await db.collection('readings').add({
      ...req.body,
      source: 'manual',
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.status(201).json({ id: docRef.id, ...req.body });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============= FIREESTORE READINGS (replaces mongo-readings) =============
app.get('/api/readings', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('readings').orderBy('timestamp', 'desc').limit(100).get();
    const readings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ success: true, readings });
  } catch (e) {
    res.json({ success: true, readings: [] });
  }
});

// ============= ANALYTICS OVERVIEW =============
app.get('/api/analytics/overview', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('bills').select('CUST_KEY').get();
    const customers = new Set();
    snap.forEach(doc => customers.add(doc.get('CUST_KEY')));
    res.json({
      totalCustomers: customers.size,
      activeMeters: customers.size,
      monthlyConsumption: 0,
      nrwAverage: 0
    });
  } catch (e) {
    res.json({ totalCustomers: 0, activeMeters: 0, monthlyConsumption: 0, nrwAverage: 0 });
  }
});

// ============= PLACEHOLDER ENDPOINTS =============
app.get('/api/water-balance-summary', authenticateToken, (req, res) => {
  res.json({ dmas: [] });
});

app.get('/api/available-periods', authenticateToken, async (req, res) => {
  try {
    const snap = await db.collection('bills').select('file_period').get();
    const periods = new Set();
    snap.forEach(doc => { const p = doc.get('file_period'); if (p) periods.add(p); });
    res.json({ periods: [...periods].sort() });
  } catch (e) {
    res.json({ periods: [] });
  }
});

// ============= START =============
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n✅ Server running on port ${PORT}`);
  console.log(`📍 http://localhost:${PORT}/api/health`);
});