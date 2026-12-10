const mongoose = require('mongoose');

async function test() {
  await mongoose.connect('mongodb://localhost:27017/water_utility_clean');
  const Bill = mongoose.model('Bill', new mongoose.Schema({}, { strict: false }), 'bills');
  
  // Get sample with coordinates
  const samples = await Bill.find({ 
    file_period: "03-2026",
    x: { $ne: null },
    y: { $ne: null }
  }).limit(10).lean();
  
  console.log("Sample coordinates from March 2026:");
  samples.forEach((r, i) => {
    console.log(`${i+1}. ${r.NAME}: lat=${r.y}, lng=${r.x}`);
  });
  
  // Check coordinate ranges
  const ranges = await Bill.aggregate([
    { $match: { file_period: "03-2026", x: { $ne: null }, y: { $ne: null } } },
    {
      $group: {
        _id: null,
        minLat: { $min: "$y" },
        maxLat: { $max: "$y" },
        minLng: { $min: "$x" },
        maxLng: { $max: "$x" }
      }
    }
  ]);
  
  console.log("\nCoordinate ranges for March 2026:");
  console.log(`Latitude (y): ${ranges[0].minLat} to ${ranges[0].maxLat}`);
  console.log(`Longitude (x): ${ranges[0].minLng} to ${ranges[0].maxLng}`);
  
  process.exit();
}

test();