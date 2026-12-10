// src/services/integratedDataAPI.js
import axios from 'axios';
import { API_URL } from '../config';

const integratedDataAPI = {
  // Dashboard summary
  getDashboardSummary: async () => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/dashboard-summary`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Get all periods
  getPeriods: async () => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/periods`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Get data by period
  getPeriodData: async (period, page = 1, limit = 50) => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/data/${period}`, {
      params: { page, limit },
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Get consumption trends
  getTrends: async () => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/trends`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Search customers
  searchCustomers: async (query, period = null) => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/search`, {
      params: { q: query, period },
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Get customer details
  getCustomerDetails: async (identifier) => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/customer/${identifier}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Get DMA analysis
  getDMAAnalysis: async (period = null) => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/dma-analysis`, {
      params: { period },
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data;
  },

  // Export period data
  exportPeriodData: async (period) => {
    const token = localStorage.getItem('token');
    const response = await axios.get(`${API_URL}/integrated/export/${period}`, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: 'blob'
    });
    return response;
  }
};

export default integratedDataAPI;