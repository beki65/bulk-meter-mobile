// analyze_imported_data.js
const mongoose = require('mongoose');
require('dotenv').config();

// Connect to your existing database
const MONGODB_URI = 'mongodb://localhost:27017/bill_database'; // Your database from import

mongoose.connect(MONGODB_URI);

const billSchema = new mongoose.Schema({}, { strict: false });
const Bill = mongoose.model('Bill', billSchema, 'bills'); // 'bills' is your collection

async function analyzeData() {
  try {
    console.log('📊 Analyzing imported water utility data...\n');
    
    // Get sample document
    const sample = await Bill.findOne();
    console.log('Sample Document Structure:');
    console.log('=' .repeat(50));
    Object.keys(sample._doc).forEach(key => {
      if (key !== '_id') {
        console.log(`${key}: ${typeof sample[key]} = ${String(sample[key]).substring(0, 50)}`);
      }
    });
    
    // Get total count
    const totalCount = await Bill.countDocuments();
    console.log(`\n📈 Total Records: ${totalCount.toLocaleString()}`);
    
    // Get unique periods
    const periods = await Bill.distinct('file_period');
    console.log(`\n📅 Periods: ${periods.sort().join(', ')}`);
    
    // Analyze fields to find consumption and billing data
    const sampleDoc = sample._doc;
    const numericFields = [];
    const dateFields = [];
    const stringFields = [];
    
    for (const [key, value] of Object.entries(sampleDoc)) {
      if (typeof value === 'number') numericFields.push(key);
      else if (value instanceof Date || (typeof value === 'string' && value.match(/\d{4}-\d{2}-\d{2}/))) dateFields.push(key);
      else if (typeof value === 'string') stringFields.push(key);
    }
    
    console.log('\n🔢 Numeric Fields (potential consumption/amount):');
    numericFields.forEach(f => console.log(`  - ${f}`));
    
    console.log('\n📅 Date Fields:');
    dateFields.forEach(f => console.log(`  - ${f}`));
    
    console.log('\n📝 String Fields (potential customer names/IDs):');
    stringFields.slice(0, 10).forEach(f => console.log(`  - ${f}`));
    
    // Get sample of customer-like data
    const customerFields = stringFields.filter(f => 
      f.toLowerCase().includes('customer') || 
      f.toLowerCase().includes('account') ||
      f.toLowerCase().includes('name') ||
      f.toLowerCase().includes('id')
    );
    
    if (customerFields.length > 0) {
      console.log('\n👥 Customer/Account Fields:');
      customerFields.forEach(f => console.log(`  - ${f}`));
      
      // Get sample customer data
      const sampleCustomers = await Bill.find().limit(5);
      console.log('\n📋 Sample Customer Records:');
      sampleCustomers.forEach((cust, idx) => {
        console.log(`\n  Record ${idx + 1}:`);
        customerFields.forEach(field => {
          if (cust[field]) console.log(`    ${field}: ${cust[field]}`);
        });
      });
    }
    
    console.log('\n✅ Analysis complete!');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

analyzeData();