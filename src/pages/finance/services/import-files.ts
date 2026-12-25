import { chooseDocument, readDocument, releaseDocument, IMPORT_FILE_LIMIT } from '../../../services/native-files.ts'
import JSZip from 'jszip'
// #ifndef WEB
// 微信构建会把动态 import 改写为分包路径字符串，直接引用财务分包内的编码表。
import { utils as codepage } from 'xlsx/dist/cpexcel.full.mjs'
// #endif
import { parseCSV, parseMobileCSV, parseWechatExcel } from './import-parser.ts'
import type { ParseContext, ParseResult } from './import-parser.ts'

async function readWechatExcel(buffer: ArrayBuffer, ctx: ParseContext): Promise<ParseResult> {
  // #ifdef WEB
  if (typeof Worker !== 'undefined') {
    let worker: Worker | undefined
    try {
      worker = new Worker(new URL('./wechat-excel.worker.ts', import.meta.url), { type: 'module' })
      const parser = worker
      const response = await new Promise<{ result?: ParseResult; error?: string } | null>(resolve => {
        parser.onmessage = event => resolve(event.data)
        parser.onerror = parser.onmessageerror = () => resolve(null)
        // 保留原缓冲区，以便不支持模块 Worker 的浏览器走本地解析。
        parser.postMessage({ buffer, ctx })
      })
      if (response?.result) return response.result
      if (response?.error != null) return Promise.reject(new Error(response.error))
    } catch {
      // Worker 被禁用或浏览器无法复制消息时仍能导入。
    } finally {
      worker?.terminate()
    }
  }
  // #endif
  return parseWechatExcel(buffer, ctx)
}
export async function decodeBill(buffer: ArrayBuffer): Promise<string> {
  // #ifdef WEB
  const utf = new TextDecoder('utf-8', {fatal:true})
  try {return utf.decode(buffer)} catch {return new TextDecoder('gbk').decode(buffer)}
  // #endif
  // #ifndef WEB
  const bytes=new Uint8Array(buffer)
  let encoded='';bytes.forEach(value=>{encoded+='%'+value.toString(16).padStart(2,'0')})
  try{return decodeURIComponent(encoded)}catch{return codepage.decode(936,bytes)}
  // #endif
}
export async function parseBillFile(name: string, buffer: ArrayBuffer, ctx: ParseContext) {
  if(name.toLowerCase().endsWith('.xlsx')) return readWechatExcel(buffer,ctx)
  if(name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(buffer).catch(error => {
      if (/encrypted/i.test(error.message)) throw new Error('ZIP 已加密，请解压后选支付宝 .csv 或微信 .xlsx')
      throw new Error('无法读取 ZIP，请重新下载账单')
    })
    const names = Object.keys(zip.files)
    const csvName = names.find(key => key.toLowerCase().endsWith('.csv'))
    if (!csvName) {
      if (names.some(key => key.toLowerCase().endsWith('.xlsx'))) throw new Error('微信账单请先解压，再选择 .xlsx 文件')
      throw new Error('压缩包中没有 CSV 账单')
    }
    buffer=await zip.file(csvName)!.async('arraybuffer')
  } else if(!name.toLowerCase().endsWith('.csv')) throw new Error('请选择 CSV、ZIP 或微信 xlsx 账单')
  const text=await decodeBill(buffer)
  return text.includes('交易分类') ? parseMobileCSV(text,ctx) : parseCSV(text,ctx)
}
export async function chooseBill(onSelected: () => void): Promise<{ name: string; buffer: ArrayBuffer }> {
  const file = await chooseDocument({ extensions: ['csv', 'zip', 'xlsx'], maxBytes: IMPORT_FILE_LIMIT })
  try {
    onSelected()
    return { name: file.name, buffer: await readDocument(file) as ArrayBuffer }
  } finally {
    await releaseDocument(file)
  }
}
