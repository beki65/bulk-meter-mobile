// ip-server.js - Run this alongside your main backend
const express = require('express');
const os = require('os');
const app = express();

// Enable CORS for mobile app
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Endpoint to get current IP
app.get('/api/get-ip', (req, res) => {
  const interfaces = os.networkInterfaces();
  const ips = [];
  
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal and non-IPv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push({
          address: iface.address,
          name: name,
          mac: iface.mac
        });
      }
    }
  }
  
  res.json({
    success: true,
    ips: ips,
    mainIp: ips[0]?.address || 'localhost',
    port: 8000,
    apiUrl: `http://${ips[0]?.address || 'localhost'}:8000/api`
  });
});

// Endpoint to test if server is reachable
app.get('/api/ping', (req, res) => {
  res.json({ success: true, message: 'Server is reachable!', timestamp: new Date().toISOString() });
});

const PORT = 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n📡 IP Discovery Server running on port ${PORT}`);
  console.log(`   Mobile app should connect to: http://YOUR_LAPTOP_IP:${PORT}/api/get-ip`);
  console.log(`   Or use: http://localhost:${PORT}/api/get-ip for testing\n`);
});