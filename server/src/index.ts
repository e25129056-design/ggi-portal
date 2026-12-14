import mongoose from 'mongoose';
import { app } from './app.js';
const { MONGODB_URI, JWT_SECRET, PORT = '4000' } = process.env;
if (!MONGODB_URI || !JWT_SECRET || JWT_SECRET.length < 32) throw new Error('Set MONGODB_URI and a JWT_SECRET of 32+ characters');
await mongoose.connect(MONGODB_URI);
app.listen(Number(PORT), () => console.log(`GGI running on port ${PORT}`));
