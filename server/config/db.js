const mongoose = require('mongoose');

let isInMemory = false;
let memoryServer = null;

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (uri && !uri.includes('YOUR_ROTATED_MONGODB') && !uri.includes('your-mongodb-cluster')) {
    try {
      console.log('Connecting to configured MongoDB URI...');
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });
      console.log('Successfully connected to MongoDB Atlas!');
      return;
    } catch (err) {
      console.warn(`MongoDB Atlas connection failed (${err.message}).`);
      console.warn('Initiating fallback to MongoDB In-Memory Server for local development/demo...');
    }
  } else {
    console.log('No valid external MONGODB_URI provided in .env.');
    console.log('Starting In-Memory MongoDB Server for testing and evaluation...');
  }

  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    isInMemory = true;
    console.log('Successfully connected to In-Memory MongoDB!');
    console.log('Note: Data will persist for the duration of the server runtime.');
  } catch (memErr) {
    console.error('Failed to start In-Memory MongoDB:', memErr.message);
    try {
      // Last resort: try local mongodb default port
      console.log('Trying local MongoDB at mongodb://127.0.0.1:27017/campusbus...');
      await mongoose.connect('mongodb://127.0.0.1:27017/campusbus', { serverSelectionTimeoutMS: 3000 });
      console.log('Connected to local MongoDB instance!');
    } catch (localErr) {
      console.error('Could not connect to any MongoDB instance. Please configure MONGODB_URI in server/.env');
      throw localErr;
    }
  }
};

const isDatabaseInMemory = () => isInMemory;

module.exports = { connectDB, isDatabaseInMemory };
