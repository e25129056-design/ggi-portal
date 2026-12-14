import mongoose from 'mongoose';
export const ROLES = ['Super Administrator','President','Registrar','Academic Director','Dean','Head of Department','Lecturer','Examination Officer','Finance Officer','Admissions Officer','Quality Assurance Officer','Research Supervisor','Student'] as const;
export type Role = (typeof ROLES)[number];
export const User = mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ROLES, required: true },
  active: { type: Boolean, default: true },
  inviteHash: String, inviteExpires: Date, sessionVersion: { type: Number, default: 0 }
}, { timestamps: true }));
export const Audit = mongoose.model('Audit', new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  action: String, target: String
}, { timestamps: true }));
