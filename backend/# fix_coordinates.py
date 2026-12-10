# fix_all_coordinates.py
import pandas as pd
import pymongo
from pymongo import MongoClient
import os
import glob

# Connect to MongoDB
client = MongoClient('mongodb://localhost:27017/')
db = client['water_utility_clean']
collection = db['bills']

CSV_DIRECTORY = r'D:\Bill fer webb'

# Get all CSV files
csv_files = glob.glob(os.path.join(CSV_DIRECTORY, "*.csv"))
csv_files.sort()

print(f"Found {len(csv_files)} CSV files")

total_updated = 0

for csv_file in csv_files:
    filename = os.path.basename(csv_file)
    period = filename.replace('.csv', '')
    
    print(f"\nProcessing {filename}...")
    
    # Read CSV with chunking for large files
    chunk_size = 10000
    updated = 0
    
    for chunk in pd.read_csv(csv_file, usecols=['CUST_KEY', 'x', 'y'], chunksize=chunk_size):
        # Clean the data
        chunk['x'] = pd.to_numeric(chunk['x'], errors='coerce')
        chunk['y'] = pd.to_numeric(chunk['y'], errors='coerce')
        
        # Remove rows with null coordinates
        chunk = chunk.dropna(subset=['x', 'y'])
        
        for _, row in chunk.iterrows():
            result = collection.update_one(
                { 
                    'CUST_KEY': str(row['CUST_KEY']),
                    'file_period': period
                },
                { 
                    '$set': { 
                        'x': float(row['x']),
                        'y': float(row['y'])
                    } 
                }
            )
            if result.modified_count > 0:
                updated += 1
    
    print(f"  ✓ Updated {updated} records for {period}")
    total_updated += updated

print(f"\n✅ Total updated: {total_updated} records")

# Verify
with_coords = collection.count_documents({ 'x': { '$ne': None }, 'y': { '$ne': None } })
print(f"Records with both x and y: {with_coords}")

# Test a few records
sample = collection.findOne({ 'x': { '$ne': None }, 'y': { '$ne': None } })
print(f"\nSample record: x={sample['x']}, y={sample['y']}")