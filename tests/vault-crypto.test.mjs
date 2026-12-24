import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import fixture from './e2e/fixtures-vault.js'
let source=await readFile(new URL('../src/pages/vault/services/vault-crypto.ts',import.meta.url),'utf8')
source=source.replace(/\/\/ #ifdef (?:MP-WEIXIN|APP-ANDROID \|\| APP-IOS)[\s\S]*?\/\/ #endif/g,'')
for(const pkg of ['@noble/ciphers/aes','@noble/hashes/argon2','@noble/hashes/utils'])source=source.replace(`from '${pkg}'`,`from '${import.meta.resolve(pkg)}'`)
const {utf8Bytes,createVault,unlockVault,encryptSecret,decryptSecret,randomPassword}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
test('Argon2id 解封一次，AES-GCM 跨端认证字段、标识与密文',async()=>{
 const master='中文 fixture master',plain='fixture密码🔑!'
 const {state,salt,encrypt,decrypt}=fixture.fixtureVault(master,'42')
 const key=await unlockVault(master,'42',state.wrappedKey)
 assert.equal(await decryptSecret(encrypt(plain),key,salt),plain)
 await assert.rejects(()=>decryptSecret('a'.repeat(64),key,salt))
 await assert.rejects(()=>encryptSecret('',key,salt))
 await assert.rejects(()=>unlockVault(master,'42','invalid'))
 const cipher=await encryptSecret(plain,key,salt,'remark')
 assert.equal(decrypt(cipher,'remark'),plain)
 const empty=encrypt('','remark')
 assert.equal(await decryptSecret(empty,key,salt,'remark'),'')
 await assert.rejects(()=>decryptSecret(empty.slice(0,-2),key,salt,'remark'))
 await assert.rejects(()=>decryptSecret(encrypt(''),key,salt,'password'))
 assert.notEqual(await encryptSecret(plain,key,salt,'remark'),cipher)
 await assert.rejects(()=>decryptSecret(cipher,key,salt,'password'))
 await assert.rejects(()=>decryptSecret(cipher,key,'01'.repeat(32),'remark'))
 await assert.rejects(()=>decryptSecret(cipher.slice(0,-2)+'xx',key,salt,'remark'))
 await assert.rejects(()=>unlockVault('wrong','42',state.wrappedKey))
 const created=await createVault(master,'42')
 assert.equal(await unlockVault(master,'42',created.wrappedKey),created.dataKey)
})
test('生成器遵守长度、各字符类型与排除易混淆字符',async()=>{
 const value=await randomPassword({length:32,uppercase:true,lowercase:true,numbers:true,symbols:true,excludeAmbiguous:true})
 assert.equal(value.length,32);assert.match(value,/[A-Z]/);assert.match(value,/[a-z]/);assert.match(value,/[2-9]/);assert.match(value,/[!@#$%^&*]/);assert.doesNotMatch(value,/[0O1lI]/)
 await assert.rejects(()=>randomPassword({length:5,lowercase:true}))
 await assert.rejects(()=>randomPassword({length:16}))
})

test('小程序UTF8不依赖TextEncoder，中文与emoji及孤立代理项兼容Web',()=>{
 for(const value of ['中文🔑','a\ud800b','\udc00',''])assert.deepEqual(utf8Bytes(value),new TextEncoder().encode(value))
})
