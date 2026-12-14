import test from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import { app } from './app.js';
process.env.JWT_SECRET = 'x'.repeat(32);
test('protected routes reject anonymous visitors', async () => {
  await request(app).get('/api/me').expect(401);
  await request(app).get('/api/users').expect(401);
});
test('writes without the app header are blocked', async () => {
  const r = await request(app).post('/api/logout'); assert.equal(r.status, 403);
});
test('bad login input is rejected', async () => {
  await request(app).post('/api/login').set('x-ggi', '1').send({ email: { $ne: null } }).expect(400);
});
test('academic records reject anonymous visitors', async () => {
  for (const url of ['/api/schools', '/api/programmes', '/api/students']) await request(app).get(url).expect(401);
  await request(app).post('/api/students').set('x-ggi', '1').send({}).expect(401);
});
import { grade, gpa } from './grading.js';
test('weighted score and credit-weighted GPA', () => {
  const scale = { assignmentWeight: 30, passMark: 50, bands: [{ letter: 'A', min: 70, points: 4 }, { letter: 'F', min: 0, points: 0 }] };
  assert.equal(grade(scale, 80, 70).final, 73);
  assert.equal(gpa([{ credits: 3, points: 4 }, { credits: 1, points: 0 }]), 3);
});
test('student portal is private and bad reset links fail', async () => {
  await request(app).get('/api/my/records').expect(401);
  await request(app).get('/api/my/credentials/ABC/pdf').expect(401);
  await request(app).post('/api/set-password').set('x-ggi', '1').send({ token: 'x', password: 'y' }).expect(400);
});

test('health endpoint responds without authentication', async () => {
  await request(app).get('/api/health').expect(200, { status: 'ok', service: 'ggi-api' });
});
