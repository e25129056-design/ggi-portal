import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from './models.js';
const { MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!MONGODB_URI || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) throw new Error('Set MONGODB_URI, ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters)');
await mongoose.connect(MONGODB_URI);
if (await User.exists({ role: 'Super Administrator' })) console.log('A Super Administrator already exists');
else {
  await User.create({ name: 'Super Administrator', email: ADMIN_EMAIL, role: 'Super Administrator', passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12) });
  console.log('Super Administrator created');
}
await mongoose.disconnect();
