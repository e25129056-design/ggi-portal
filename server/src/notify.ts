import nodemailer from 'nodemailer';
import { Notification } from './models.js';

export function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendEmail(to: string, subject: string, text: string) {
  if (!isSmtpConfigured() || !to) return false;
  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
    });
    return true;
  } catch (err) {
    console.warn('Email delivery skipped:', (err as Error).message);
    return false;
  }
}

export async function createNotification(opts: {
  userId?: string;
  targetRole?: string;
  title: string;
  message: string;
  category?: string;
  link?: string;
  createdBy?: string;
  emailTo?: string;
}) {
  const doc = await Notification.create({
    userId: opts.userId,
    targetRole: opts.targetRole,
    title: opts.title,
    message: opts.message,
    category: opts.category || 'General',
    link: opts.link || '',
    readBy: [],
    createdBy: opts.createdBy,
  });
  if (opts.emailTo) {
    await sendEmail(opts.emailTo, `[GGI] ${opts.title}`, opts.message);
  }
  return doc;
}
