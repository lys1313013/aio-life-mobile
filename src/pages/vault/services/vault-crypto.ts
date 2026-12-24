// #ifdef APP-ANDROID || APP-IOS
import { secureRandomHex } from '@/uni_modules/aio-secure-random'
// #endif
import { gcm } from '@noble/ciphers/aes'
import { argon2idAsync } from '@noble/hashes/argon2'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils'

// 小程序无须依赖浏览器 TextEncoder；与其 UTF-8 和孤立代理项替换规则一致。
export function utf8Bytes(value) {
  const bytes = []
  for (const char of value) {
    let code = char.codePointAt(0)
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63))
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
  }
  return new Uint8Array(bytes)
}

// k1 与 Web 共用固定参数，不能从服务端输入动态选择算法或内存用量。
async function wrappingKey(password, salt) {
  const input = utf8Bytes(password)
  try {
    return await argon2idAsync(input, hexToBytes(salt), { m: 19456, t: 2, p: 1, dkLen: 32 })
  } finally {
    input.fill(0)
  }
}

async function seal(bytes, key, context) {
  const nonce = await secureBytes(12)
  const data = gcm(key, nonce, utf8Bytes(context)).encrypt(bytes)
  return bytesToHex(nonce) + bytesToHex(data)
}

function open(value, key, context) {
  const bytes = hexToBytes(value)
  return gcm(key, bytes.subarray(0, 12), utf8Bytes(context)).decrypt(bytes.subarray(12))
}

export async function createVault(password, ownerId) {
  const salt = await newSalt()
  const key = await wrappingKey(password, salt)
  const dataKey = await secureBytes(32)
  try {
    const box = await seal(dataKey, key, 'aio/key/1/' + ownerId)
    return { wrappedKey: 'k1.' + salt + '.' + box, dataKey: bytesToHex(dataKey) }
  } finally {
    key.fill(0)
    dataKey.fill(0)
  }
}

export function isVaultKey(value) {
  return typeof value === 'string' && /^k1[.][a-f0-9]{64}[.][a-f0-9]{120}$/.test(value)
}

export async function unlockVault(password, ownerId, wrappedKey) {
  if (!isVaultKey(wrappedKey)) throw new Error('密码库密钥格式异常')
  const [, salt, box] = wrappedKey.split('.')
  const key = await wrappingKey(password, salt)
  try {
    return bytesToHex(open(box, key, 'aio/key/1/' + ownerId))
  } finally {
    key.fill(0)
  }
}

function context(salt, field) {
  if (!/^[a-f0-9]{64}$/.test(salt)) throw new Error('密码记录标识异常')
  return 'aio/1/' + salt + '/' + field
}

export async function encryptSecret(value, key, salt, field = 'password') {
  if (field === 'password' && !value) throw new Error('密码不能为空')
  return 'v1.' + await seal(utf8Bytes(value), hexToBytes(key), context(salt, field))
}

export async function decryptSecret(value, key, salt, field = 'password') {
  // 空备注也应验证完整的 12 字节 IV 和 16 字节认证标签。
  if (typeof value !== 'string' || !/^v1[.][a-f0-9]{56,}$/.test(value) || value.length % 2 !== 1 || (field !== 'remark' && value.length === 59))
    throw new Error('密码记录密文格式异常')
  const bytes = open(value.slice(3), hexToBytes(key), context(salt, field))
  // 微信运行时可能没有 TextDecoder。认证成功后严格解码 UTF-8。
  return decodeURIComponent(bytesToHex(bytes).replace(/../g, '%$&'))
}

export async function secureBytes(length) {
  // #ifdef APP-ANDROID || APP-IOS
  const nativeHex = secureRandomHex(length)
  if (typeof nativeHex !== 'string' || nativeHex.length !== length * 2 || !/^[0-9a-f]+$/i.test(nativeHex)) throw new Error('系统安全随机数生成失败')
  return hexToBytes(nativeHex)
  // #endif
  // #ifdef MP-WEIXIN
  return new Promise((resolve,reject)=>wx.getRandomValues({length,success:r=>resolve(new Uint8Array(r.randomValues)),fail:()=>reject(new Error('安全随机数不可用'))}))
  // #endif
  // #ifndef MP-WEIXIN || APP-ANDROID || APP-IOS
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint8Array(length))
  throw new Error('当前环境缺少安全随机数能力，不能生成密码或新密钥')
  // #endif
}
export async function newSalt() {return bytesToHex(await secureBytes(32))}
export async function randomPassword(options) {
  const groups=[]
  if(options.uppercase)groups.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
  if(options.lowercase)groups.push('abcdefghijklmnopqrstuvwxyz')
  if(options.numbers)groups.push('0123456789')
  if(options.symbols)groups.push('!@#$%^&*')
  if(!groups.length)throw new Error('至少选择一种字符类型')
  const pools=groups.map(g=>options.excludeAmbiguous?g.replace(/[0O1lI]/g,''):g)
  const length=Number(options.length)
  if(!Number.isInteger(length)||length<Math.max(6,pools.length)||length>128)throw new Error('密码长度应为 6 至 128')
  const all=pools.join(''),result=[]
  let bytes=await secureBytes(256),index=0
  async function pick(n){let b=0;do{if(index>=bytes.length){bytes=await secureBytes(256);index=0}b=bytes[index++]}while(b>=Math.floor(256/n)*n);return b%n}
  for(const group of pools)result.push(group[await pick(group.length)])
  while(result.length<length)result.push(all[await pick(all.length)])
  for(let i=result.length-1;i>0;i--){const j=await pick(i+1);[result[i],result[j]]=[result[j],result[i]]}
  return result.join('')
}
