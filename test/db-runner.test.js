import test from 'node:test';
import assert from 'node:assert/strict';
import { isRecognizedConsolidatedMigrationHistory, isRecognizedHistoricalMigrationChecksum, isRecognizedPreviousMigrationChecksum, parseEnvFile, parsePostgresUrl } from '../scripts/db.mjs';

test('environment parser reads quoted and unquoted values without shell expansion', () => {
  const env = parseEnvFile([
    '# ignored',
    'POSTGREST_DB_URI=postgresql://user:pass%24word@localhost:5432/temenin',
    'EMAIL_FROM="notifications@temenin.invalid"',
    'EMPTY=',
  ].join('\n'));
  assert.equal(env.POSTGREST_DB_URI, 'postgresql://user:pass%24word@localhost:5432/temenin');
  assert.equal(env.EMAIL_FROM, 'notifications@temenin.invalid');
  assert.equal(env.EMPTY, '');
});

test('PostgreSQL URI parser validates the connection string for the Node driver', () => {
  const connection = parsePostgresUrl('postgresql://migration:pa%3Ass@127.0.0.1:55432/temenin?sslmode=require');
  assert.equal(connection, 'postgresql://migration:pa%3Ass@127.0.0.1:55432/temenin?sslmode=require');
  assert.throws(() => parsePostgresUrl('http://localhost/database'));
  assert.throws(() => parsePostgresUrl('postgresql://localhost/temenin'));
});

test('recognizes only a complete pre-consolidation migration history', () => {
  const history = new Map([
    ['0001_temenin_auth.sql', 'b7ef78abc5dc669203911e5b11812f72f9a83e86222b6a577c89e4deacdd7614'],
    ['0002_demo_content.sql', '7db003c36b71a9d1f1b9dfc29e3a082b923173c5a66ba8a26e52c6ba98738005'],
    ['0003_otp_resend_backoff.sql', '3df210fc98477437ca034112026d9ecd52cab0b275d08906c440583cd98207ef'],
    ['0004_public_image_urls.sql', 'aee99836498e6c47b8493a109b7893ad6b82eefb1e0d1ea32358d92a678f3e1f'],
    ['0005_public_categories.sql', '4550d9d55813370486e7936a8019b56099b1e51ccd73036bfcbd2961ef535658'],
    ['0006_public_partners.sql', '6965ba11a93da1c894be031c109663d89cf749fba19e839816f7b882f1f9a4b4'],
    ['0007_admin_password_auth.sql', '9a9ee73cf964bc1fa21a595b908bfb32dafa549a791f42b35afaebc8f00534f0'],
    ['0008_admin_prototype_management.sql', '2847d3584511820d25a01a3200d671b61fc3ae35e5e3de59c452a475312e8a84'],
    ['0009_admin_fee_settings.sql', '5b7ff5bdd5266e642824a0d63768143befc579e3dbed537e69076a45c3be052b'],
    ['0010_single_app_fee.sql', '7ff8b772a4f65a4237982a7781d75923d1dede559ddc46b40dc734ac53ac1630'],
    ['0011_order_accounting.sql', 'e440189dc1b78a109076433f1b3dccf17a2ce06e9e7cb33bf3f1f54169a3752c'],
    ['0012_admin_partner_report_access.sql', 'd40706d788f911412d71e5792f3f9f22d4f4a8876c7dd3ea6cc89a70f1fe3f3f'],
    ['0013_production_orders.sql', '8d4297fc0afa463661851f1934d7f476171906823f0b6e2948843aa60dfc5da8'],
    ['0014_shared_partners.sql', '08d072bfdb52ee36ad3e65a2ee1d84061ceb9599e0d57d0e08f2efc4f5e3fe1c'],
  ]);
  assert.equal(isRecognizedConsolidatedMigrationHistory(history), true);
  history.delete('0014_shared_partners.sql');
  assert.equal(isRecognizedConsolidatedMigrationHistory(history), false);
  assert.equal(isRecognizedHistoricalMigrationChecksum('0013_production_orders.sql', '504032aab1de7a6222d48f12f69a97066c7d3abc08bf758c8b0075dfe3f3925a'), true);
  assert.equal(isRecognizedHistoricalMigrationChecksum('0013_production_orders.sql', '0'.repeat(64)), false);
});


test('recognizes the previous checksum of the bootstrap migration separately from legacy history', () => {
  const previousChecksum = '906c1f357f071ef15fe9ad9b5674d5d7a29a080660788975e5b4c49e6be7b5c2';
  assert.equal(isRecognizedPreviousMigrationChecksum('0001_temenin_auth.sql', previousChecksum), true);
  assert.equal(isRecognizedHistoricalMigrationChecksum('0001_temenin_auth.sql', previousChecksum), false);
  assert.equal(isRecognizedPreviousMigrationChecksum('0001_temenin_auth.sql', '0'.repeat(64)), false);
  assert.equal(isRecognizedPreviousMigrationChecksum(
    '0036_talent_public_uuid.sql',
    '65b15e73512441cdd0f566e2494a0afa238ec4b60b59ac90a41053a561a076ff',
  ), true);
});
