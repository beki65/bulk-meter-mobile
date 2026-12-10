import React, { useState, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Polygon, Marker, Popup, FeatureGroup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import 'leaflet-draw';
import { Box, Paper, Typography, CircularProgress, Alert, Chip, Stack, IconButton, Tooltip, Button, Drawer, Fab, Select, MenuItem, FormControl, InputLabel } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import DeleteIcon from '@mui/icons-material/Delete';
import DrawIcon from '@mui/icons-material/ShowChart';
import MenuIcon from '@mui/icons-material/Menu';
import CloseIcon from '@mui/icons-material/Close';
import PeopleIcon from '@mui/icons-material/People';
import LayersClearIcon from '@mui/icons-material/LayersClear';
import axios from 'axios';

// Fix for default markers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

// Component to handle drawing
function DrawingControl({ onPolygonCreated, onPolygonEdited, onPolygonDeleted, selectedDMA, polygonColor }) {
  const map = useMap();
  const drawnItemsRef = useRef(null);
  
  useEffect(() => {
    if (!map) return;
    
    // Create a FeatureGroup to store drawn items
    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);
    drawnItemsRef.current = drawnItems;
    
    // Initialize draw control
    const drawControl = new L.Control.Draw({
      edit: {
        featureGroup: drawnItems,
        edit: true,
        remove: true
      },
      draw: {
        polygon: {
          shapeOptions: { color: polygonColor, weight: 3 },
          allowIntersection: false,
          showArea: true
        },
        polyline: false,
        rectangle: false,
        circle: false,
        marker: false,
        circlemarker: false
      }
    });
    map.addControl(drawControl);
    
    // Handle polygon creation
    map.on(L.Draw.Event.CREATED, (e) => {
      const layer = e.layer;
      drawnItems.addLayer(layer);
      if (onPolygonCreated) {
        onPolygonCreated(layer, selectedDMA);
      }
    });
    
    // Handle polygon edits
    map.on(L.Draw.Event.EDITED, (e) => {
      e.layers.eachLayer(layer => {
        if (onPolygonEdited) {
          onPolygonEdited(layer, selectedDMA);
        }
      });
    });
    
    // Handle polygon deletion
    map.on(L.Draw.Event.DELETED, (e) => {
      e.layers.eachLayer(layer => {
        if (onPolygonDeleted) {
          onPolygonDeleted(layer, selectedDMA);
        }
      });
    });
    
    // Cleanup
    return () => {
      map.removeControl(drawControl);
      map.removeLayer(drawnItems);
    };
  }, [map, selectedDMA, polygonColor, onPolygonCreated, onPolygonEdited, onPolygonDeleted]);
  
  return null;
}

export default function DMAMap() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [showCustomers, setShowCustomers] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [selectedDMA, setSelectedDMA] = useState('DMA-JFR');
  const [dmaPolygons, setDmaPolygons] = useState({});
  const [saving, setSaving] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  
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
  
  // Load existing polygons
  const loadPolygons = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/dma-polygons`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const polygons = {};
      response.data.forEach(poly => {
        if (poly.coordinates && poly.coordinates[0]) {
          const positions = poly.coordinates[0].map(coord => [coord[1], coord[0]]);
          polygons[poly.dmaId] = positions;
        }
      });
      setDmaPolygons(polygons);
    } catch (error) {
      console.error('Error loading polygons:', error);
    }
  };
  
  // Load customers
  const loadCustomers = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/customers-locations?limit=1000`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setCustomers(response.data.customers || []);
      setShowCustomers(true);
    } catch (error) {
      console.error('Error loading customers:', error);
      setError('Failed to load customers');
    } finally {
      setLoading(false);
    }
  };
  
  const clearCustomers = () => {
    setShowCustomers(false);
    setCustomers([]);
  };
  
  // Save polygon to server
  const savePolygon = async () => {
    if (!dmaPolygons[selectedDMA]) {
      alert(`No polygon drawn for ${dmaNames[selectedDMA]}. Draw one first!`);
      return;
    }
    
    setSaving(true);
    const positions = dmaPolygons[selectedDMA];
    const coordinates = positions.map(pos => [pos[1], pos[0]]);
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
      alert(`✅ ${dmaNames[selectedDMA]} saved successfully!`);
    } catch (error) {
      console.error('Error saving polygon:', error);
      alert('Error saving polygon');
    } finally {
      setSaving(false);
    }
  };
  
  // Polygon event handlers
  const handlePolygonCreated = (layer, dmaId) => {
    const positions = layer.getLatLngs()[0].map(latLng => [latLng.lat, latLng.lng]);
    setDmaPolygons(prev => ({ ...prev, [dmaId]: positions }));
  };
  
  const handlePolygonEdited = (layer, dmaId) => {
    const positions = layer.getLatLngs()[0].map(latLng => [latLng.lat, latLng.lng]);
    setDmaPolygons(prev => ({ ...prev, [dmaId]: positions }));
  };
  
  const handlePolygonDeleted = (layer, dmaId) => {
    setDmaPolygons(prev => {
      const newPolygons = { ...prev };
      delete newPolygons[dmaId];
      return newPolygons;
    });
  };
  
  // Refresh map
  const refreshMap = () => {
    setMapKey(prev => prev + 1);
    loadPolygons();
  };
  
  useEffect(() => {
    loadPolygons();
  }, []);
  
  const toggleDrawer = () => {
    setDrawerOpen(!drawerOpen);
  };
  
  const mapCenter = [9.01, 38.79];
  
  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }
  
  return (
    <Box sx={{ position: 'relative', height: '100%' }}>
      <Paper sx={{ p: 2, mb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h6" sx={{ fontWeight: 600, color: '#1e3a8a' }}>
          🗺️ DMA Map Editor - Draw Your Boundaries
        </Typography>
        <Box>
          <Tooltip title="Refresh">
            <IconButton onClick={refreshMap}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Paper>
      
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      
      <Box sx={{ position: 'relative', height: 'calc(100vh - 200px)' }}>
        <MapContainer
          key={mapKey}
          center={mapCenter}
          zoom={14}
          style={{ height: '100%', width: '100%', borderRadius: '12px' }}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          />
          
          {/* Existing DMA Polygons */}
          {Object.entries(dmaPolygons).map(([dmaId, positions]) => (
            <Polygon
              key={dmaId}
              positions={positions}
              pathOptions={{
                color: colors[dmaId] || '#888',
                fillColor: colors[dmaId] || '#888',
                fillOpacity: 0.3,
                weight: 3
              }}
            >
              <Popup>
                <strong>{dmaNames[dmaId] || dmaId}</strong><br />
                Click Edit to modify
              </Popup>
            </Polygon>
          ))}
          
          {/* Customer Markers */}
          {showCustomers && customers.map((customer, idx) => (
            <Marker
              key={`customer-${idx}`}
              position={[customer.lat, customer.lng]}
            >
              <Popup>
                <b>{customer.name || 'Unknown'}</b><br />
                💧 {customer.consumption || 0} m³<br />
                📅 {customer.period || 'N/A'}<br />
                🗺️ {dmaNames[customer.dma] || 'Unknown'}
              </Popup>
            </Marker>
          ))}
          
          {/* Drawing Control */}
          <DrawingControl
            onPolygonCreated={handlePolygonCreated}
            onPolygonEdited={handlePolygonEdited}
            onPolygonDeleted={handlePolygonDeleted}
            selectedDMA={selectedDMA}
            polygonColor={colors[selectedDMA]}
          />
        </MapContainer>
        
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
            backgroundColor: '#1976d2'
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
              width: 300,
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
              color="success" 
              startIcon={saving ? <CircularProgress size={20} /> : <SaveIcon />} 
              onClick={savePolygon} 
              disabled={saving}
              sx={{ mb: 2 }}
            >
              {saving ? 'Saving...' : 'Save to Server'}
            </Button>
            
            <Button 
              fullWidth 
              variant="contained" 
              color="warning" 
              startIcon={<PeopleIcon />} 
              onClick={loadCustomers} 
              sx={{ mb: 1 }}
            >
              Show Customers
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
                1. Select DMA zone above<br/>
                2. Click the polygon icon ✏️ on the map (top-left corner)<br/>
                3. Click on map to add points<br/>
                4. Double-click to finish polygon<br/>
                5. Click "Save to Server" to store<br/>
                6. Use edit tools to modify existing polygons
              </Typography>
            </Box>
            
            <Box sx={{ mt: 2 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                📋 Saved Polygons:
              </Typography>
              {Object.keys(dmaPolygons).map(dmaId => (
                <Chip
                  key={dmaId}
                  label={dmaNames[dmaId] || dmaId}
                  size="small"
                  sx={{ m: 0.5, backgroundColor: colors[dmaId], color: 'white' }}
                />
              ))}
              {Object.keys(dmaPolygons).length === 0 && (
                <Typography variant="caption" color="textSecondary">
                  No polygons drawn yet. Draw one!
                </Typography>
              )}
            </Box>
          </Box>
        </Drawer>
      </Box>
    </Box>
  );
}