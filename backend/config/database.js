const mongoose = require('mongoose');

let reconnectTimer = null;

async function connectDB() {
  const mongoURI = process.env.MONGODB_URI || (
    process.env.NODE_ENV === 'production'
      ? null
      : 'mongodb://127.0.0.1:27017/cinevora'
  );
  if (!mongoURI) throw new Error('MONGODB_URI is required in production');

  try {
    await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 3000,
    });
    console.log('MongoDB connected');
    return true;
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    // In development, if a remote Atlas URI fails (e.g. IP whitelist), try local MongoDB fallback if different
    const localUri = 'mongodb://127.0.0.1:27017/cinevora';
    if (process.env.NODE_ENV !== 'production' && mongoURI !== localUri) {
      try {
        await mongoose.connect(localUri, { serverSelectionTimeoutMS: 2000 });
        console.log('MongoDB connected (local development fallback)');
        return true;
      } catch (localErr) {
        console.warn('Local MongoDB fallback also unavailable:', localErr.message);
      }
    }
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    console.warn('Continuing without MongoDB in development mode.');
    return false;
  }
}

function setupDatabaseRecovery() {
  mongoose.connection.on('disconnected', () => {
    if (process.env.NODE_ENV === 'test' || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectDB().catch(() => {});
    }, 15000);
    if (reconnectTimer.unref) reconnectTimer.unref();
  });
}

module.exports = connectDB;
module.exports.setupDatabaseRecovery = setupDatabaseRecovery;
