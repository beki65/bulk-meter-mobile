// frontend/src/components/IntegratedCustomerTable.js
import React, { useState, useEffect } from 'react';
import {
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  InputAdornment,
  IconButton,
  Chip,
  Box,
  Typography,
  CircularProgress,
  Alert,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  Card,
  CardContent,
  Divider  // Added missing Divider import
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityIcon from '@mui/icons-material/Visibility';
import DownloadIcon from '@mui/icons-material/Download';
import WaterDropIcon from '@mui/icons-material/WaterDrop';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import CloseIcon from '@mui/icons-material/Close';  // Added missing CloseIcon import
import axios from 'axios';
import { API_URL } from '../config';

export default function IntegratedCustomerTable({ initialPeriod }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({ records: [], total: 0 });
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState(initialPeriod || '');

  useEffect(() => {
    loadPeriods();
  }, []);

  useEffect(() => {
    if (selectedPeriod) {
      loadData();
    }
  }, [selectedPeriod, page, rowsPerPage]);

  const loadPeriods = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/billing/periods`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success && response.data.periods.length > 0) {
        setPeriods(response.data.periods);
        if (!selectedPeriod && response.data.periods[0]) {
          setSelectedPeriod(response.data.periods[0].period);
        }
      }
    } catch (error) {
      console.error('Error loading periods:', error);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/billing/period/${selectedPeriod}`, {
        params: { page: page + 1, limit: rowsPerPage },
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        setData({
          records: response.data.records || [],
          total: response.data.total || 0
        });
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchTerm.trim()) {
      loadData();
      return;
    }
    
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/billing/search`, {
        params: { q: searchTerm, period: selectedPeriod, limit: 100 },
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        setData({
          records: response.data.results || [],
          total: response.data.count || 0
        });
      }
    } catch (error) {
      console.error('Error searching:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = async (customer) => {
    setSelectedCustomer(customer);
    setDetailsOpen(true);
    
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/billing/customer/${customer.CUST_KEY || customer.METER_KEY}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        setSelectedCustomer(response.data.customer);
      }
    } catch (error) {
      console.error('Error loading customer details:', error);
    }
  };

  const handleExport = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/billing/export/${selectedPeriod}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `water_bills_${selectedPeriod}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('Error exporting:', error);
    }
  };

  return (
    <Box>
      <Paper sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} sm={4}>
            <TextField
              select
              fullWidth
              size="small"
              label="Select Period"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              SelectProps={{ native: true }}
            >
              {periods.map((p) => (
                <option key={p.period} value={p.period}>
                  {p.period} ({p.count.toLocaleString()} records)
                </option>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={5}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by name, account number, or meter key..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton onClick={handleSearch} edge="end">
                      <SearchIcon />
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
          </Grid>
          <Grid item xs={12} sm={3}>
            <Button
              fullWidth
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={handleExport}
            >
              Export to CSV
            </Button>
          </Grid>
        </Grid>
      </Paper>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={4}>
          <Card>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography color="textSecondary" variant="caption">Total Records</Typography>
                  <Typography variant="h5">{data.total.toLocaleString()}</Typography>
                </Box>
                <WaterDropIcon sx={{ fontSize: 40, color: '#1976d2', opacity: 0.5 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography color="textSecondary" variant="caption">Current Page</Typography>
                  <Typography variant="h5">{page + 1} of {Math.ceil(data.total / rowsPerPage)}</Typography>
                </Box>
                <AttachMoneyIcon sx={{ fontSize: 40, color: '#4caf50', opacity: 0.5 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography color="textSecondary" variant="caption">Showing</Typography>
                  <Typography variant="h5">{Math.min(rowsPerPage, data.total)} of {data.total}</Typography>
                </Box>
                <LocationOnIcon sx={{ fontSize: 40, color: '#ff9800', opacity: 0.5 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f5f5f5' }}>
                <TableCell><strong>Customer Name</strong></TableCell>
                <TableCell><strong>Account Number</strong></TableCell>
                <TableCell><strong>Contract Number</strong></TableCell>
                <TableCell><strong>Address</strong></TableCell>
                <TableCell align="right"><strong>Consumption (m³)</strong></TableCell>
                <TableCell align="right"><strong>Amount (ETB)</strong></TableCell>
                <TableCell><strong>Meter Key</strong></TableCell>
                <TableCell align="center"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} align="center">
                    <CircularProgress size={40} />
                  </TableCell>
                </TableRow>
              ) : data.records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center">
                    <Typography color="textSecondary">No records found</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                data.records.map((record, index) => (
                  <TableRow key={index} hover>
                    <TableCell>{record.NAME || '-'}</TableCell>
                    <TableCell>
                      <Chip label={record.CUST_KEY || '-'} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>{record.CONTRACT_NUMBER || '-'}</TableCell>
                    <TableCell sx={{ maxWidth: 200 }}>
                      <Typography variant="body2" noWrap>{record.ADDRESS || '-'}</Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography fontWeight="bold" color="primary">
                        {record.TOT_CONS?.toLocaleString() || 0}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography fontWeight="bold" color="success.main">
                        {record.TOT_AMNT?.toLocaleString() || 0}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={record.METER_KEY || '-'} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell align="center">
                      <IconButton
                        size="small"
                        color="primary"
                        onClick={() => handleViewDetails(record)}
                      >
                        <VisibilityIcon />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={data.total}
          page={page}
          onPageChange={(e, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[25, 50, 100]}
        />
      </Paper>

      <Dialog open={detailsOpen} onClose={() => setDetailsOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          Customer Details
          <IconButton
            aria-label="close"
            onClick={() => setDetailsOpen(false)}
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selectedCustomer && (
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <Typography variant="subtitle2" color="textSecondary">Customer Name</Typography>
                <Typography variant="body1" gutterBottom>{selectedCustomer.NAME || '-'}</Typography>
                
                <Typography variant="subtitle2" color="textSecondary">Customer Key</Typography>
                <Typography variant="body1" gutterBottom>{selectedCustomer.CUST_KEY || '-'}</Typography>
                
                <Typography variant="subtitle2" color="textSecondary">Contract Number</Typography>
                <Typography variant="body1" gutterBottom>{selectedCustomer.CONTRACT_NUMBER || '-'}</Typography>
              </Grid>
              <Grid item xs={12} md={6}>
                <Typography variant="subtitle2" color="textSecondary">Meter Key</Typography>
                <Typography variant="body1" gutterBottom>{selectedCustomer.METER_KEY || '-'}</Typography>
                
                <Typography variant="subtitle2" color="textSecondary">Meter Diameter</Typography>
                <Typography variant="body1" gutterBottom>{selectedCustomer.METER_DIAMETER || '-'} inches</Typography>
                
                <Typography variant="subtitle2" color="textSecondary">DMA Zone</Typography>
                <Chip label={selectedCustomer.dma || 'Unknown'} size="small" color="primary" />
              </Grid>
              <Grid item xs={12}>
                <Divider sx={{ my: 1 }} />
                <Typography variant="subtitle2" color="textSecondary">Address</Typography>
                <Typography variant="body2">{selectedCustomer.ADDRESS || '-'}</Typography>
              </Grid>
              {selectedCustomer.history && selectedCustomer.history.length > 0 && (
                <Grid item xs={12}>
                  <Typography variant="subtitle1" gutterBottom sx={{ mt: 2 }}>Consumption History</Typography>
                  <TableContainer component={Paper} variant="outlined">
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Period</TableCell>
                          <TableCell align="right">Consumption (m³)</TableCell>
                          <TableCell align="right">Amount (ETB)</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {selectedCustomer.history.map((h, idx) => (
                          <TableRow key={idx}>
                            <TableCell>{h.file_period}</TableCell>
                            <TableCell align="right">{h.TOT_CONS?.toLocaleString() || 0}</TableCell>
                            <TableCell align="right">{h.TOT_AMNT?.toLocaleString() || 0}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Grid>
              )}
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailsOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}