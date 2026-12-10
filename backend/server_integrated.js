// server_integrated.js - Full integration with cleaned water utility data
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const turf = require('@turf/turf');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 8000;
const JWT_SECRET = process.env.JWT_SECRET || 'water-utility-secret-key-2026';

// ============= MIDDLEWARE =============
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:8000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Logging middleware
app.use((req, res, next) => {
  console.log(`📡 ${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

// ============= DATABASE CONNECTIONS =============

// Connection to cleaned water utility data
const cleanDB = mongoose.createConnection('mongodb://localhost:27017/water_utility_clean', {
  useNewUrlParser: true,
  useUnifiedTopology: true
});

// Connection to user/auth database (original)
const authDB = mongoose.createConnection('mongodb://localhost:27017/water-utility', {
  useNewUrlParser: true,
  useUnifiedTopology: true
});

let Bill, User, AuditLog;

cleanDB.once('open', async () => {
  console.log('✅ Connected to Cleaned Water Utility Database');
  
  // Define schema for cleaned bills
  const BillSchema = new mongoose.Schema({
    NAME: String,
    CUST_KEY: String,
    CONTRACT_NUMBER: String,
    CHARGE_GROUP: String,
    ROUTE_KEY: String,
    READING_DATE: mongoose.Schema.Types.Mixed,
    PERIOD: String,
    ADDRESS: String,
    METER_KEY: String,
    x: Number,
    y: Number,
    TOT_CONS: Number,
    METER_DIAMETER: Number,
    TOT_AMNT: Number,
    file_period: String,
    import_date: Date,
    cleaned_at: Date
  }, { strict: false });
  
  Bill = cleanDB.model('Bill', BillSchema, 'bills');
});

authDB.once('open', () => {
  console.log('✅ Connected to Authentication Database');
  
  // User Schema
  const UserSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    role: { type: String, required: true },
    password: { type: String, required: true },
    dmaAccess: [{ type: String }],
    isActive: { type: Boolean, default: true },
    isFirstLogin: { type: Boolean, default: true },
    lastLogin: { type: Date },
    createdAt: { type: Date, default: Date.now }
  });
  
  // Audit Log Schema
  const AuditLogSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    username: String,
    action: String,
    details: mongoose.Schema.Types.Mixed,
    ipAddress: String,
    userAgent: String,
    timestamp: { type: Date, default: Date.now }
  });
  
  User = authDB.model('User', UserSchema);
  AuditLog = authDB.model('AuditLog', AuditLogSchema);
});

// Wait for connections
const waitForConnections = () => {
  return new Promise((resolve) => {
    const checkInterval = setInterval(() => {
      if (Bill && User) {
        clearInterval(checkInterval);
        resolve();
      }
    }, 100);
  });
};

// ============= AUTHENTICATION MIDDLEWARE =============
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
};

const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

// ============= DMA BOUNDARIES =============
const jafarPoints = [
  [8.979636347139426, 38.77195634015269],
  [8.979636158497764, 38.77195652879431],
  [8.979431105032548, 38.77203934247541],
  [8.97906891307927, 38.77217818272439],
  [8.978507515551664, 38.772419644026904],
  [8.978175506261138, 38.772550938610145],
  [8.977591471736453, 38.772796927312086],
  [8.977280590309874, 38.77292822189533],
  [8.976851996498473, 38.77311686353791],
  [8.976542624205022, 38.77325872205312],
  [8.976240797577292, 38.77335983397361],
  [8.97602348240533, 38.773447363695766],
  [8.975780511969985, 38.77354847561619],
  [8.975347390759184, 38.77371900766112],
  [8.974651680382223, 38.77401177949043],
  [8.974102355919731, 38.774248713393526],
  [8.973860894617529, 38.77436642577845],
  [8.97350926659619, 38.7745460126222],
  [8.973240640897478, 38.774681834604834],
  [8.97256153098498, 38.77510741015034],
  [8.97209068144603, 38.77467277980661],
  [8.971849220144168, 38.77414156494185],
  [8.971897512405532, 38.77236682437054],
  [8.972911649874831, 38.77181146337491],
  [8.97349115700005, 38.771642440463054],
  [8.974046517995447, 38.77076110670966],
  [8.973805056693964, 38.76951758100337],
  [8.973901641215102, 38.76898636613844],
  [8.974275906233755, 38.76833442062227],
  [8.974951997880217, 38.76747723299903],
  [8.974843340294916, 38.76620956116246],
  [8.975302116769164, 38.765871515339114],
  [8.975736747112819, 38.766257853422424],
  [8.977113076534504, 38.76725991782588],
  [8.978175506263053, 38.768938073875745],
  [8.978839524843256, 38.770248001439924],
  [8.979636347139426, 38.77195634015269]
];

const yekaPoints = [
  [9.029017912043312, 38.78849768813164],
  [9.028443849295689, 38.789564196561656],
  [9.027918400968499, 38.790424581522444],
  [9.02648326677666, 38.7928383443932],
  [9.024673298811315, 38.79582083122469],
  [9.023091809833955, 38.79855373221239],
  [9.021952831980474, 38.80064259264863],
  [9.02146902670024, 38.801435118639816],
  [9.020125706676403, 38.801491027278864],
  [9.019886420962713, 38.80122421799934],
  [9.02031943126993, 38.799822848515156],
  [9.020572586777817, 38.79886941325783],
  [9.020681958997546, 38.79756940361311],
  [9.020786742866662, 38.79663530752286],
  [9.021000201304433, 38.79489036619764],
  [9.02126425850455, 38.79207004604635],
  [9.02142489374706, 38.79047871752653],
  [9.021424444226238, 38.78969152516328],
  [9.021675076243461, 38.78855753310056],
  [9.022131445605163, 38.78678367356396],
  [9.022370177800921, 38.785778476256695],
  [9.02244779282681, 38.78549918101537],
  [9.022811964806563, 38.78558779627207],
  [9.023135087654916, 38.78566560294601],
  [9.023915883989899, 38.78587409866449],
  [9.025208894795346, 38.786185277389166],
  [9.026357516287758, 38.78666343588946],
  [9.027850784057836, 38.78762024306299],
  [9.029068396595626, 38.788341612462496],
  [9.029058873865926, 38.78842828323634],
  [9.029017912043312, 38.78849768813164]
];

const jafarPolygon = turf.polygon([jafarPoints.map(p => [p[1], p[0]])]);
const yekaPolygon = turf.polygon([yekaPoints.map(p => [p[1], p[0]])]);

function determineDMA(latitude, longitude) {
  if (!latitude || !longitude) return 'DMA-UNKNOWN';
  const point = turf.point([longitude, latitude]);
  if (turf.booleanPointInPolygon(point, jafarPolygon)) return 'DMA-JFR';
  if (turf.booleanPointInPolygon(point, yekaPolygon)) return 'DMA-YKA';
  return 'DMA-UNKNOWN';
}

// ============= AUTHENTICATION ENDPOINTS =============
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password, rememberMe } = req.body;
    
    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    
    if (!user.isActive) {
      return res.status(401).json({ error: 'Account is disabled' });
    }
    
    let isPasswordValid = false;
    if (password === 'AAWSA') {
      isPasswordValid = true;
      if (user.isFirstLogin) {
        return res.status(200).json({ requirePasswordChange: true, userId: user._id });
      }
    } else {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }
    
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    
    user.lastLogin = new Date();
    await user.save();
    
    const tokenExpiry = rememberMe ? '7d' : '24h';
    const token = jwt.sign(
      { userId: user._id, username: user.username, role: user.role, fullName: user.name, dmaAccess: user.dmaAccess },
      JWT_SECRET,
      { expiresIn: tokenExpiry }
    );
    
    res.json({ 
      success: true, 
      token, 
      user: { 
        id: user._id, 
        username: user.username, 
        fullName: user.name, 
        role: user.role, 
        dmaAccess: user.dmaAccess, 
        isFirstLogin: user.isFirstLogin 
      }
    });
    
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { currentPassword, newPassword, userId } = req.body;
    
    let user;
    if (req.user) {
      user = await User.findById(req.user.userId);
    } else if (userId) {
      user = await User.findById(userId);
    }
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    let isValid = false;
    if (currentPassword === 'AAWSA' && user.isFirstLogin) {
      isValid = true;
    } else {
      isValid = await bcrypt.compare(currentPassword, user.password);
    }
    
    if (!isValid) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }
    
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.isFirstLogin = false;
    await user.save();
    
    res.json({ success: true });
    
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    res.json({ 
      id: user._id, 
      username: user.username, 
      fullName: user.name, 
      role: user.role, 
      dmaAccess: user.dmaAccess, 
      isFirstLogin: user.isFirstLogin 
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user info' });
  }
});

// ============= WATER UTILITY DATA ENDPOINTS =============

// Dashboard summary
app.get('/api/dashboard/summary', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const totalRecords = await Bill.countDocuments();
    const periods = await Bill.distinct('file_period');
    const uniqueCustomers = await Bill.distinct('CUST_KEY');
    const uniqueMeters = await Bill.distinct('METER_KEY');
    
    // Get latest period stats
    const latestPeriod = periods.sort().reverse()[0];
    const latestStats = await Bill.aggregate([
      { $match: { file_period: latestPeriod } },
      {
        $group: {
          _id: null,
          totalConsumption: { $sum: '$TOT_CONS' },
          totalAmount: { $sum: '$TOT_AMNT' },
          customerCount: { $sum: 1 }
        }
      }
    ]);
    
    res.json({
      success: true,
      totalRecords,
      totalPeriods: periods.length,
      uniqueCustomers: uniqueCustomers.length,
      uniqueMeters: uniqueMeters.length,
      latestPeriod,
      latestConsumption: latestStats[0]?.totalConsumption || 0,
      latestAmount: latestStats[0]?.totalAmount || 0,
      latestCustomers: latestStats[0]?.customerCount || 0
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get periods list
app.get('/api/periods', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    const periods = await Bill.distinct('file_period');
    const periodStats = [];
    
    for (const period of periods.sort().reverse()) {
      const stats = await Bill.aggregate([
        { $match: { file_period: period } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalConsumption: { $sum: '$TOT_CONS' },
            totalAmount: { $sum: '$TOT_AMNT' }
          }
        }
      ]);
      
      periodStats.push({
        period,
        count: stats[0]?.count || 0,
        totalConsumption: stats[0]?.totalConsumption || 0,
        totalAmount: stats[0]?.totalAmount || 0
      });
    }
    
    res.json({ success: true, periods: periodStats });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get data by period
app.get('/api/data/:period', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const { period } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    
    const records = await Bill.find({ file_period: period })
      .select('NAME CUST_KEY CONTRACT_NUMBER ADDRESS TOT_CONS TOT_AMNT METER_KEY PERIOD x y')
      .skip(skip)
      .limit(limit)
      .lean();
    
    const total = await Bill.countDocuments({ file_period: period });
    
    // Get DMA distribution for this period
    const dmaDistribution = {};
    records.forEach(record => {
      const dma = determineDMA(record.y, record.x);
      dmaDistribution[dma] = (dmaDistribution[dma] || 0) + 1;
    });
    
    res.json({
      success: true,
      period,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      dmaDistribution,
      records
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get consumption trends
app.get('/api/trends', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const trends = await Bill.aggregate([
      {
        $group: {
          _id: '$file_period',
          totalConsumption: { $sum: '$TOT_CONS' },
          totalAmount: { $sum: '$TOT_AMNT' },
          avgConsumption: { $avg: '$TOT_CONS' },
          recordCount: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);
    
    res.json({ success: true, trends });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Search customers
app.get('/api/search', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const { q, period, limit = 100 } = req.query;
    
    let query = {};
    if (period) query.file_period = period;
    
    if (q) {
      query.$or = [
        { NAME: { $regex: q, $options: 'i' } },
        { CUST_KEY: { $regex: q, $options: 'i' } },
        { CONTRACT_NUMBER: { $regex: q, $options: 'i' } },
        { ADDRESS: { $regex: q, $options: 'i' } },
        { METER_KEY: { $regex: q, $options: 'i' } }
      ];
    }
    
    const results = await Bill.find(query)
      .select('NAME CUST_KEY CONTRACT_NUMBER ADDRESS TOT_CONS TOT_AMNT METER_KEY file_period')
      .limit(parseInt(limit))
      .lean();
    
    res.json({ success: true, count: results.length, results });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get customer details
app.get('/api/customer/:identifier', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const { identifier } = req.params;
    
    const customer = await Bill.findOne({
      $or: [
        { CUST_KEY: identifier },
        { METER_KEY: identifier },
        { CONTRACT_NUMBER: identifier }
      ]
    }).lean();
    
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    
    // Get customer history
    const history = await Bill.find({
      $or: [
        { CUST_KEY: customer.CUST_KEY },
        { METER_KEY: customer.METER_KEY }
      ]
    })
    .select('file_period TOT_CONS TOT_AMNT PERIOD')
    .sort({ file_period: -1 })
    .lean();
    
    // Get DMA for this customer
    const dma = determineDMA(customer.y, customer.x);
    
    res.json({
      success: true,
      customer: {
        ...customer,
        dma
      },
      history
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get DMA analysis
app.get('/api/dma-analysis', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const { period } = req.query;
    let query = {};
    if (period) query.file_period = period;
    
    const customers = await Bill.find(query)
      .select('CUST_KEY x y TOT_CONS TOT_AMNT')
      .lean();
    
    const dmaStats = {
      'DMA-JFR': { customers: [], totalConsumption: 0, totalAmount: 0, count: 0 },
      'DMA-YKA': { customers: [], totalConsumption: 0, totalAmount: 0, count: 0 },
      'DMA-UNKNOWN': { customers: [], totalConsumption: 0, totalAmount: 0, count: 0 }
    };
    
    customers.forEach(customer => {
      const dma = determineDMA(customer.y, customer.x);
      dmaStats[dma].customers.push(customer);
      dmaStats[dma].totalConsumption += customer.TOT_CONS || 0;
      dmaStats[dma].totalAmount += customer.TOT_AMNT || 0;
      dmaStats[dma].count += 1;
    });
    
    res.json({
      success: true,
      period: period || 'all',
      dmas: {
        JFR: {
          name: 'Jafar DMA',
          customerCount: dmaStats['DMA-JFR'].count,
          totalConsumption: dmaStats['DMA-JFR'].totalConsumption,
          totalAmount: dmaStats['DMA-JFR'].totalAmount,
          averageConsumption: dmaStats['DMA-JFR'].count > 0 ? dmaStats['DMA-JFR'].totalConsumption / dmaStats['DMA-JFR'].count : 0
        },
        YKA: {
          name: 'Yeka DMA',
          customerCount: dmaStats['DMA-YKA'].count,
          totalConsumption: dmaStats['DMA-YKA'].totalConsumption,
          totalAmount: dmaStats['DMA-YKA'].totalAmount,
          averageConsumption: dmaStats['DMA-YKA'].count > 0 ? dmaStats['DMA-YKA'].totalConsumption / dmaStats['DMA-YKA'].count : 0
        },
        UNKNOWN: {
          name: 'Unknown DMA',
          customerCount: dmaStats['DMA-UNKNOWN'].count,
          totalConsumption: dmaStats['DMA-UNKNOWN'].totalConsumption,
          totalAmount: dmaStats['DMA-UNKNOWN'].totalAmount,
          averageConsumption: dmaStats['DMA-UNKNOWN'].count > 0 ? dmaStats['DMA-UNKNOWN'].totalConsumption / dmaStats['DMA-UNKNOWN'].count : 0
        }
      }
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Export period data to CSV
app.get('/api/export/:period', authenticateToken, async (req, res) => {
  try {
    await waitForConnections();
    
    const { period } = req.params;
    const records = await Bill.find({ file_period: period })
      .select('NAME CUST_KEY CONTRACT_NUMBER ADDRESS TOT_CONS TOT_AMNT METER_KEY PERIOD')
      .lean();
    
    if (records.length === 0) {
      return res.status(404).json({ error: 'No records found' });
    }
    
    const fields = ['NAME', 'CUST_KEY', 'CONTRACT_NUMBER', 'ADDRESS', 'TOT_CONS', 'TOT_AMNT', 'METER_KEY', 'PERIOD'];
    const csvRows = [fields.join(',')];
    
    for (const record of records) {
      const row = fields.map(field => {
        let value = record[field] || '';
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      });
      csvRows.push(row.join(','));
    }
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=water_bills_${period}.csv`);
    res.send(csvRows.join('\n'));
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Water Utility Integrated Server',
    databases: {
      clean: cleanDB.readyState === 1 ? 'connected' : 'disconnected',
      auth: authDB.readyState === 1 ? 'connected' : 'disconnected'
    },
    timestamp: new Date().toISOString()
  });
});

// Initialize default users
const initializeDefaultUsers = async () => {
  await waitForConnections();
  
  try {
    const userCount = await User.countDocuments();
    if (userCount > 0) {
      console.log(`✅ Users already exist (${userCount} users)`);
      return;
    }
    
    const defaultUsers = [
      { username: 'admin', name: 'System Administrator', role: 'admin', password: 'AAWSA' },
      { username: 'engineer1', name: 'Water Engineer', role: 'engineer', password: 'AAWSA' },
      { username: 'tech1', name: 'Field Technician', role: 'technician', password: 'AAWSA' }
    ];
    
    for (const userData of defaultUsers) {
      const hashedPassword = await bcrypt.hash(userData.password, 10);
      await User.create({
        username: userData.username,
        name: userData.name,
        email: `${userData.username}@waterutility.com`,
        role: userData.role,
        password: hashedPassword,
        isFirstLogin: true,
        dmaAccess: ['DMA-JFR', 'DMA-YKA']
      });
      console.log(`✅ User created: ${userData.username} (${userData.role})`);
    }
  } catch (error) {
    console.error('Error creating default users:', error);
  }
};

// Start server
app.listen(PORT, '0.0.0.0', async () => {
  await waitForConnections();
  await initializeDefaultUsers();
  
  console.log(`\n🚀 Water Utility Integrated Server running on port ${PORT}`);
  console.log(`📊 API available at http://localhost:${PORT}/api`);
  console.log(`\n📡 Available endpoints:`);
  console.log(`   POST   /api/auth/login - Login`);
  console.log(`   GET    /api/dashboard/summary - Dashboard stats`);
  console.log(`   GET    /api/periods - List all periods`);
  console.log(`   GET    /api/data/:period - Get period data`);
  console.log(`   GET    /api/trends - Consumption trends`);
  console.log(`   GET    /api/search?q=term - Search`);
  console.log(`   GET    /api/customer/:id - Customer details`);
  console.log(`   GET    /api/dma-analysis - DMA analysis`);
  console.log(`   GET    /api/export/:period - Export to CSV`);
  console.log(`\n💡 Test credentials: admin / AAWSA`);
});