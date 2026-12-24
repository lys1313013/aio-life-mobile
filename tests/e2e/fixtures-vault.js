// 模拟数据。用 Node 的 AES-GCM 独立核验移动端密文。
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');
const { argon2id } = require('@noble/hashes/argon2');

function fixtureVault(master, ownerId) {
  const salt = '02'.repeat(32);
  const dataKey = randomBytes(32);
  const keySalt = randomBytes(32);
  const wrappingKey = argon2id(master, keySalt, { m: 19456, t: 2, p: 1, dkLen: 32 });
  function seal(value, key, context) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context));
    return Buffer.concat([iv, cipher.update(value), cipher.final(), cipher.getAuthTag()]).toString('hex');
  }
  const wrappedKey = 'k1.' + keySalt.toString('hex') + '.' + seal(dataKey, wrappingKey, 'aio/key/1/' + ownerId);
  const encrypt = (value, field = 'password') => 'v1.' + seal(value, dataKey, 'aio/1/' + salt + '/' + field);
  function decrypt(value, field = 'password') {
    const box = Buffer.from(value.slice(3), 'hex');
    const cipher = createDecipheriv('aes-256-gcm', dataKey, box.subarray(0, 12));
    cipher.setAAD(Buffer.from('aio/1/' + salt + '/' + field));
    cipher.setAuthTag(box.subarray(-16));
    return Buffer.concat([cipher.update(box.subarray(12, -16)), cipher.final()]).toString();
  }
  return { salt, encrypt, decrypt, state: { ownerId, wrappedKey } };
}
module.exports = { fixtureVault };
