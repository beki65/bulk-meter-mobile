const mongoose = require('mongoose');
const turf = require('@turf/turf');

// Your actual Jafar polygon (same as in server.js)
const jafarPoints = [
  [38.77195634015269, 8.979636347139426],
  [38.77195652879431, 8.979636158497764],
  [38.77203934247541, 8.979431105032548],
  [38.77217818272439, 8.97906891307927],
  [38.772419644026904, 8.978507515551664],
  [38.772550938610145, 8.978175506261138],
  [38.772796927312086, 8.977591471736453],
  [38.77292822189533, 8.977280590309874],
  [38.77311686353791, 8.976851996498473],
  [38.77325872205312, 8.976542624205022],
  [38.77335983397361, 8.976240797577292],
  [38.773447363695766, 8.97602348240533],
  [38.77354847561619, 8.975780511969985],
  [38.77371900766112, 8.975347390759184],
  [38.77401177949043, 8.974651680382223],
  [38.774248713393526, 8.974102355919731],
  [38.77436642577845, 8.973860894617529],
  [38.7745460126222, 8.97350926659619],
  [38.774681834604834, 8.973240640897478],
  [38.77510741015034, 8.97256153098498],
  [38.77467277980661, 8.97209068144603],
  [38.77414156494185, 8.971849220144168],
  [38.77236682437054, 8.971897512405532],
  [38.77181146337491, 8.972911649874831],
  [38.771642440463054, 8.97349115700005],
  [38.77076110670966, 8.974046517995447],
  [38.76951758100337, 8.973805056693964],
  [38.76898636613844, 8.973901641215102],
  [38.76833442062227, 8.974275906233755],
  [38.76747723299903, 8.974951997880217],
  [38.76620956116246, 8.974843340294916],
  [38.765871515339114, 8.975302116769164],
  [38.766257853422424, 8.975736747112819],
  [38.76725991782588, 8.977113076534504],
  [38.768938073875745, 8.978175506263053],
  [38.770248001439924, 8.978839524843256],
  [38.77195634015269, 8.979636347139426]
];

const jafarPolygon = turf.polygon([jafarPoints]);

async function testPolygon() {
  await mongoose.connect('mongodb://localhost:27017/water_utility_clean');
  const Bill = mongoose.model('Bill', new mongoose.Schema({}, { strict: false }), 'bills');
  
  // Get sample records after swap
  const samples = await Bill.find({ 
    file_period: "03-2026",
    x: { $ne: null },
    y: { $ne: null }
  }).limit(20).lean();
  
  console.log("Testing polygon matching after coordinate swap:\n");
  let matchCount = 0;
  
  samples.forEach((record, i) => {
    // After swap: y = latitude, x = longitude
    const point = turf.point([record.x, record.y]);
    const isInJafar = turf.booleanPointInPolygon(point, jafarPolygon);
    
    console.log(`${i+1}. ${record.NAME}`);
    console.log(`   Coordinates: lat=${record.y}, lng=${record.x}`);
    console.log(`   In Jafar DMA: ${isInJafar ? 'YES ✓' : 'NO'}`);
    console.log('---');
    
    if (isInJafar) matchCount++;
  });
  
  console.log(`\nMatched ${matchCount} out of ${samples.length} records to Jafar DMA`);
  
  process.exit();
}

testPolygon();