// discovery-server.js
const express = require('express');
const os = require('os');
const app = express();

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

const getComputerInfo = () => {
  const interfaces = os.networkInterfaces();
  const ips = [];
  
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push({
          address: iface.address,
          name: name,
          mac: iface.mac
        });
      }
    }
  }
  
  return {
    computerName: os.hostname(),
    os: os.platform(),
    cpuCores: os.cpus().length,
    totalMemory: Math.round(os.totalmem() / (1024 * 1024 * 1024)) + ' GB',
    uptime: Math.floor(os.uptime() / 3600) + ' hours',
    ips: ips,
    mainIp: ips[0]?.address || 'localhost',
    port: 8000,
    apiUrl: `http://${ips[0]?.address || 'localhost'}:8000/api`,
    discoveryPort: 3001,
    discoveryUrl: `http://${ips[0]?.address || 'localhost'}:3001/api/discover`,
    role: 'backend',
    timestamp: new Date().toISOString()
  };
};

app.get('/api/discover', (req, res) => {
  res.json(getComputerInfo());
});

app.get('/api/ping', (req, res) => {
  res.json({ success: true, computerName: os.hostname(), timestamp: new Date().toISOString() });
});

const DISCOVERY_PORT = 3001;
app.listen(DISCOVERY_PORT, '0.0.0.0', () => {
  const info = getComputerInfo();
  console.log(`\n📡 Discovery Server running on ${info.computerName}`);
  console.log(`   Discovery URL: http://${info.mainIp}:${DISCOVERY_PORT}/api/discover`);
  console.log(`   API URL: http://${info.mainIp}:8000/api\n`);
});