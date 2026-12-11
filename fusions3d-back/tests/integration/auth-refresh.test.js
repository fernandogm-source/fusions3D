const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.JWT_SECRET ??= 'test-access-secret-with-at-least-32-bytes!!';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-bytes!';

const app = require('../../src/app');
const userService = require('../../src/services/user.service');
const { hashPassword } = require('../../src/utils/password.util');
const Role = require('../../src/models/role.model');
const User = require('../../src/models/user.model');
const RefreshToken = require('../../src/models/refresh-token.model');

const EMAIL = 'ana@test.com';
const PASSWORD = 'contraseña-segura-123';

let mongod;
let server;
let baseUrl;
let userId;

function cookiesFrom(response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]);
}

function refreshCookie(cookies) {
  return cookies.find((cookie) => cookie.startsWith('fusions3d_refresh='));
}

async function login() {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD })
  });
  assert.equal(response.status, 200);
  return refreshCookie(cookiesFrom(response));
}

async function refresh(cookie) {
  const response = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: 'POST',
    headers: { Cookie: cookie }
  });
  return { status: response.status, body: await response.json(), cookies: cookiesFrom(response) };
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('fusions3d-test-auth-refresh'));
  await Promise.all([User.createIndexes(), RefreshToken.createIndexes()]);

  const role = await Role.create({ name: 'USER' });
  const user = await User.create({ email: EMAIL, username: 'ana', passwordHash: await hashPassword(PASSWORD), role: role._id });
  userId = String(user._id);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

test('dos renovaciones simultáneas con el mismo token solo crean una sesión nueva', async () => {
  const cookie = await login();
  const before = await RefreshToken.countDocuments({ userId });

  const results = await Promise.all([refresh(cookie), refresh(cookie), refresh(cookie)]);
  const ok = results.filter((result) => result.status === 200);
  const rotated = results.filter((result) => result.status === 409);

  assert.equal(ok.length, 1);
  assert.equal(rotated.length, 2);
  rotated.forEach((result) => {
    assert.equal(result.body.error.code, 'REFRESH_TOKEN_ROTATED');
    // No borra las cookies que acaba de dejar la renovación ganadora.
    assert.equal(result.cookies.length, 0);
  });
  assert.equal(await RefreshToken.countDocuments({ userId }), before + 1);
});

test('un token renovado hace tiempo ya no sirve y se cierran las cookies', async () => {
  const cookie = await login();
  await refresh(cookie);
  await RefreshToken.updateMany({ userId }, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });

  const { status, body, cookies } = await refresh(cookie);

  assert.equal(status, 401);
  assert.equal(body.error.code, 'SESSION_EXPIRED');
  assert.ok(cookies.some((value) => value.startsWith('fusions3d_refresh=')));
});

test('cambiar la contraseña revoca todos los refresh tokens del usuario', async () => {
  const cookie = await login();

  await userService.update(userId, { password: 'otra-contraseña-segura-456' }, userId);

  const { status, body } = await refresh(cookie);
  assert.equal(status, 401);
  assert.equal(body.error.code, 'SESSION_EXPIRED');
  assert.equal(await RefreshToken.countDocuments({ userId, revokedAt: null }), 0);
});
