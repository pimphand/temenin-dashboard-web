import test from 'node:test';
import assert from 'node:assert/strict';
import { customerOtpRequestBody } from '../src/lib/customer-auth-form.js';

test('customer login request sends email only', () => {
  assert.deepEqual(customerOtpRequestBody('login', 'ada@example.invalid', 'ignored name'), {
    email: 'ada@example.invalid',
  });
});

test('customer registration request includes a trimmed name', () => {
  assert.deepEqual(customerOtpRequestBody('register', 'ada@example.invalid', '  Ada  '), {
    email: 'ada@example.invalid',
    name: 'Ada',
  });
  assert.equal(customerOtpRequestBody('register', 'ada@example.invalid', ' '), null);
});
