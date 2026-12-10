# clean_and_migrate.py
import pymongo
from pymongo import MongoClient
from datetime import datetime

# Connect to MongoDB
client = MongoClient('mongodb://localhost:27017/')
source_db = client['bill_database']  # Original database
source_collection = source_db['bills']

# Create new database for cleaned data
target_db = client['water_utility_clean']
target_collection = target_db['bills']

# Fields you want to keep
selected_fields = [
    'NAME',
    'CUST_KEY',
    'CONTRACT_NUMBER',
    'CHARGE_GROUP',
    'ROUTE_KEY',
    'READING_DATE',
    'PERIOD',
    'ADDRESS',
    'METER_KEY',
    'x',  # longitude
    'y',  # latitude
    'TOT_CONS',
    'METER_DIAMETER',
    'TOT_AMNT',
    'file_period',  # Keep for period filtering
    'import_date'   # Keep for tracking
]

print("="*60)
print("🔄 CLEANING AND MIGRATING DATA")
print("="*60)

# Get total records
total_records = source_collection.count_documents({})
print(f"\n📊 Total records to process: {total_records:,}")

# Process in batches
batch_size = 5000
processed = 0
inserted = 0
skipped = 0

# Get all records
cursor = source_collection.find({})

batch = []
for record in cursor:
    # Create cleaned record with only selected fields
    cleaned_record = {}
    
    for field in selected_fields:
        if field in record:
            value = record[field]
            # Handle NaN values
            if isinstance(value, float) and str(value) == 'nan':
                cleaned_record[field] = None
            else:
                cleaned_record[field] = value
        else:
            cleaned_record[field] = None
    
    # Add metadata
    cleaned_record['cleaned_at'] = datetime.now()
    
    batch.append(cleaned_record)
    processed += 1
    
    # Insert batch when it reaches batch_size
    if len(batch) >= batch_size:
        result = target_collection.insert_many(batch)
        inserted += len(result.inserted_ids)
        print(f"✓ Processed {processed:,} records...")
        batch = []

# Insert remaining records
if batch:
    result = target_collection.insert_many(batch)
    inserted += len(result.inserted_ids)

print(f"\n✅ Migration complete!")
print(f"   Records processed: {processed:,}")
print(f"   Records inserted: {inserted:,}")
print(f"   Records skipped: {skipped}")

# Create indexes for better performance
print("\n🔧 Creating indexes...")
target_collection.create_index('CUST_KEY')
target_collection.create_index('METER_KEY')
target_collection.create_index('file_period')
target_collection.create_index([('x', pymongo.ASCENDING), ('y', pymongo.ASCENDING)])
print("✓ Indexes created")

# Verify the new collection
new_count = target_collection.count_documents({})
print(f"\n📊 New collection has {new_count:,} records")

# Show sample from cleaned data
sample = target_collection.find_one()
print("\n📋 Sample cleaned record:")
print("-" * 40)
for key, value in sample.items():
    if value is not None:
        print(f"  {key}: {value}")

client.close()
print("\n✅ Done! New database 'water_utility_clean' created")