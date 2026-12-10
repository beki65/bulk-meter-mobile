import React, { useEffect, useRef, useState } from 'react';
import {
  Box, Paper, Typography, Button, Select, MenuItem, FormControl,
  InputLabel, CircularProgress, Alert, Chip, IconButton, Tooltip,
  Drawer, Fab, Badge, Divider
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import DrawIcon from '@mui/icons-material/ShowChart';
import PeopleIcon from '@mui/icons-material/People';
import LayersClearIcon from '@mui/icons-material/LayersClear';
import MenuIcon from '@mui/icons-material/Menu';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export default function DMAMapEditor() {
  const mapRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [selectedDMA, setSelectedDMA] = useState('DMA-JFR');
  const [polygons, setPolygons] = useState([]);
  const [showCustomers, setShowCustomers] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [customerCount, setCustomerCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const colors = {
    'DMA-JFR': '#ff4444',
    'DMA-YKA': '#44ff44',
    'DMA-K1': '#4444ff',
    'DMA-2019': '#ff44ff'
  };

  const dmaNames = {
    'DMA-JFR': 'Jafar DMA',
    'DMA-YKA': 'Yeka DMA',
    'DMA-K1': 'K-1 DMA',
    'DMA-2019': '2019 DMA'
  };

  // Load Leaflet scripts
  useEffect(() => {
    const loadLeaflet = async () => {
      if (window.L) {
        setLeafletLoaded(true);
        return;
      }

      // Load CSS
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);

      const drawLink = document.createElement('link');
      drawLink.rel = 'stylesheet';
      drawLink.href = 'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css';
      document.head.appendChild(drawLink);

      // Load JS
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => {
        const drawScript = document.createElement('script');
        drawScript.src = 'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js';
        drawScript.onload = () => setLeafletLoaded(true);
        document.head.appendChild(drawScript);
      };
      document.head.appendChild(script);
    };

    loadLeaflet();
  }, []);

  // Initialize map
  useEffect(() => {
    if (leafletLoaded && mapRef.current && !window.dmaMap) {
      initMap();
    }
  }, [leafletLoaded]);

  const initMap = () => {
    const L = window.L;
    
    window.dmaMap = L.map(mapRef.current).setView([9.01, 38.79], 14);
    
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> contributors'
    }).addTo(window.dmaMap);
    
    window.drawnItems = new L.FeatureGroup();
    window.dmaMap.addLayer(window.drawnItems);
    
    window.drawControl = new L.Control.Draw({
      edit: { featureGroup: window.drawnItems },
      draw: { polygon: true, polyline: false, rectangle: false, circle: false, marker: false, circlemarker: false }
    });
    window.dmaMap.addControl(window.drawControl);
    
    window.currentPolygon = null;
    window.customerLayer = null;
    
    window.dmaMap.on(L.Draw.Event.CREATED, function(e) {
      if (window.currentPolygon) window.drawnItems.removeLayer(window.currentPolygon);
      window.currentPolygon = e.layer;
      window.drawnItems.addLayer(window.currentPolygon);
      setStatus(`Polygon drawn for ${dmaNames[selectedDMA]}. Click Save to store.`);
    });
    
    loadPolygons();
    setLoading(false);
  };

  const loadPolygons = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/dma-polygons`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const polygonsData = response.data;
      setPolygons(polygonsData);
      
      const L = window.L;
      polygonsData.forEach(poly => {
        if (poly.coordinates && poly.coordinates[0]) {
          const latlngs = poly.coordinates[0].map(coord => [coord[1], coord[0]]);
          const polygon = L.polygon(latlngs, {
            color: poly.color || colors[poly.dmaId] || '#888888',
            weight: 3,
            opacity: 0.8,
            fillOpacity: 0.3
          }).addTo(window.drawnItems);
          
          polygon.bindPopup(`${dmaNames[poly.dmaId]}<br>${poly.name || ''}`);
        }
      });
    } catch (error) {
      console.error('Error loading polygons:', error);
    }
  };

  const loadCustomers = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/customers-locations?limit=2000`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setCustomerCount(response.data.customers.length);
      
      if (window.customerLayer) {
        window.dmaMap.removeLayer(window.customerLayer);
      }
      
      const L = window.L;
      window.customerLayer = L.layerGroup().addTo(window.dmaMap);
      
      response.data.customers.forEach(customer => {
        if (customer.lat && customer.lng) {
          const color = colors[customer.dma] || '#999999';
          
          L.circleMarker([customer.lat, customer.lng], {
            radius: 4,
            color: color,
            fillColor: color,
            fillOpacity: 0.7,
            weight: 1.5
          }).addTo(window.customerLayer)
            .bindPopup(`
              <b>${customer.name || 'Unknown'}</b><br>
              💧 Consumption: ${customer.consumption || 0} m³<br>
              📅 Period: ${customer.period || 'N/A'}<br>
              🗺️ DMA: ${dmaNames[customer.dma] || 'Unknown'}
            `);
        }
      });
      
      setShowCustomers(true);
      setStatus(`Showing ${response.data.customers.length} customers on map`);
    } catch (error) {
      console.error('Error loading customers:', error);
      setStatus('Error loading customers');
    }
  };

  const clearCustomers = () => {
    if (window.customerLayer) {
      window.dmaMap.removeLayer(window.customerLayer);
      window.customerLayer = null;
      setShowCustomers(false);
      setStatus('Customers cleared from map');
    }
  };

  const savePolygon = async () => {
    if (!window.currentPolygon) {
      setStatus('No polygon to save! Draw a polygon first.');
      return;
    }
    
    setSaving(true);
    const latlngs = window.currentPolygon.getLatLngs()[0];
    const coordinates = latlngs.map(latlng => [latlng.lng, latlng.lat]);
    coordinates.push(coordinates[0]);
    
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${API_URL}/dma-polygons`, {
        dmaId: selectedDMA,
        name: dmaNames[selectedDMA],
        coordinates: [coordinates],
        color: colors[selectedDMA]
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      setStatus(`✅ ${dmaNames[selectedDMA]} polygon saved successfully!`);
      loadPolygons();
    } catch (error) {
      setStatus('Error saving polygon');
    } finally {
      setSaving(false);
    }
  };

  const deletePolygon = async () => {
    if (!window.currentPolygon) {
      setStatus('No polygon to delete');
      return;
    }
    
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${API_URL}/dma-polygons/${selectedDMA}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (window.currentPolygon) window.drawnItems.removeLayer(window.currentPolygon);
      window.currentPolygon = null;
      setStatus(`Deleted ${selectedDMA} polygon`);
      loadPolygons();
    } catch (error) {
      setStatus('Error deleting polygon');
    }
  };

  const startDrawing = () => {
    const L = window.L;
    new L.Draw.Polygon(window.dmaMap, { 
      shapeOptions: { color: colors[selectedDMA], weight: 3 } 
    }).enable();
    setStatus(`Click on map to draw ${dmaNames[selectedDMA]} polygon`);
  };

  const editPolygon = () => {
    if (window.currentPolygon) {
      const edit = new window.L.Edit.Polygon(window.currentPolygon);
      edit.enable();
      setStatus('Drag vertices to edit polygon');
    } else {
      setStatus('No polygon to edit');
    }
  };

  const toggleDrawer = () => {
    setDrawerOpen(!drawerOpen);
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="60vh">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ 
      position: 'relative', 
      width: '100%', 
      height: 'calc(100vh - 180px)', 
      overflow: 'hidden',
      borderRadius: 2,
      bgcolor: '#f5f5f5'
    }}>
      {/* Map Container */}
      <div 
        ref={mapRef} 
        style={{ 
          width: '100%', 
          height: '100%',
          backgroundColor: '#f0f0f0'
        }} 
      />
      
      {/* Floating Action Button */}
      <Fab
        color="primary"
        size="medium"
        onClick={toggleDrawer}
        sx={{
          position: 'absolute',
          top: 16,
          right: 16,
          zIndex: 1000,
          backgroundColor: '#1976d2',
          '&:hover': { backgroundColor: '#1565c0' }
        }}
      >
        {drawerOpen ? <CloseIcon /> : <MenuIcon />}
      </Fab>
      
      {/* Side Drawer Controls */}
      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={toggleDrawer}
        variant="persistent"
        sx={{
          '& .MuiDrawer-paper': {
            width: 320,
            position: 'absolute',
            top: 0,
            right: 0,
            height: '100%',
            backgroundColor: 'rgba(255,255,255,0.98)',
            borderLeft: '1px solid #e0e0e0',
            boxShadow: '-2px 0 8px rgba(0,0,0,0.1)'
          }
        }}
      >
        <Box sx={{ p: 2, height: '100%', overflowY: 'auto' }}>
          <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e3a8a', borderBottom: '2px solid #1976d2', pb: 1 }}>
            ✏️ DMA Zone Editor
          </Typography>
          
          <FormControl fullWidth size="small" sx={{ mt: 2, mb: 2 }}>
            <InputLabel>Select DMA</InputLabel>
            <Select value={selectedDMA} label="Select DMA" onChange={(e) => setSelectedDMA(e.target.value)}>
              <MenuItem value="DMA-JFR">
                <Box display="flex" alignItems="center" gap={1}>
                  <Box sx={{ width: 12, height: 12, borderRadius: 2, bgcolor: '#ff4444' }} />
                  Jafar DMA (Red)
                </Box>
              </MenuItem>
              <MenuItem value="DMA-YKA">
                <Box display="flex" alignItems="center" gap={1}>
                  <Box sx={{ width: 12, height: 12, borderRadius: 2, bgcolor: '#44ff44' }} />
                  Yeka DMA (Green)
                </Box>
              </MenuItem>
              <MenuItem value="DMA-K1">
                <Box display="flex" alignItems="center" gap={1}>
                  <Box sx={{ width: 12, height: 12, borderRadius: 2, bgcolor: '#4444ff' }} />
                  K-1 DMA (Blue)
                </Box>
              </MenuItem>
              <MenuItem value="DMA-2019">
                <Box display="flex" alignItems="center" gap={1}>
                  <Box sx={{ width: 12, height: 12, borderRadius: 2, bgcolor: '#ff44ff' }} />
                  2019 DMA (Purple)
                </Box>
              </MenuItem>
            </Select>
          </FormControl>
          
          <Button 
            fullWidth 
            variant="contained" 
            startIcon={<DrawIcon />} 
            onClick={startDrawing} 
            sx={{ mb: 1, backgroundColor: '#1976d2' }}
          >
            Draw New Polygon
          </Button>
          
          <Button 
            fullWidth 
            variant="outlined" 
            startIcon={<EditIcon />} 
            onClick={editPolygon} 
            sx={{ mb: 1 }}
          >
            Edit Current
          </Button>
          
          <Button 
            fullWidth 
            variant="outlined" 
            color="error" 
            startIcon={<DeleteIcon />} 
            onClick={deletePolygon} 
            sx={{ mb: 1 }}
          >
            Delete Current
          </Button>
          
          <Button 
            fullWidth 
            variant="contained" 
            color="success" 
            startIcon={saving ? <CircularProgress size={20} /> : <SaveIcon />} 
            onClick={savePolygon} 
            disabled={saving}
            sx={{ mb: 2 }}
          >
            {saving ? 'Saving...' : 'Save to Server'}
          </Button>
          
          <Divider sx={{ my: 2 }} />
          
          <Button 
            fullWidth 
            variant="contained" 
            color="warning" 
            startIcon={<PeopleIcon />} 
            onClick={loadCustomers} 
            sx={{ mb: 1 }}
          >
            Show Customers {customerCount > 0 && `(${customerCount})`}
          </Button>
          
          {showCustomers && (
            <Button 
              fullWidth 
              variant="outlined" 
              startIcon={<LayersClearIcon />} 
              onClick={clearCustomers}
              sx={{ mb: 2 }}
            >
              Clear Customers
            </Button>
          )}
          
          <Box sx={{ mt: 2, p: 2, bgcolor: '#e3f2fd', borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
              💡 Instructions:
            </Typography>
            <Typography variant="caption" color="textSecondary" component="div">
              1. Select DMA zone from dropdown<br/>
              2. Click "Draw New Polygon"<br/>
              3. Click on map to add points<br/>
              4. Double-click to finish polygon<br/>
              5. Click "Save to Server" to store<br/>
              6. Use "Edit Current" to adjust vertices
            </Typography>
          </Box>
          
          <Alert severity="info" sx={{ mt: 2 }} icon={<CheckCircleIcon fontSize="small" />}>
            <Typography variant="caption" sx={{ fontWeight: 500 }}>
              {status}
            </Typography>
          </Alert>
          
          {polygons.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                📋 Saved Polygons:
              </Typography>
              {polygons.map(poly => (
                <Chip
                  key={poly.dmaId}
                  label={poly.name || poly.dmaId}
                  size="small"
                  sx={{ m: 0.5, backgroundColor: poly.color || colors[poly.dmaId], color: 'white' }}
                />
              ))}
            </Box>
          )}
        </Box>
      </Drawer>
    </Box>
  );
}