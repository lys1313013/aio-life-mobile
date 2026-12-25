import { parseWechatExcel, type ParseContext } from './import-parser.ts'

self.onmessage = ({ data }: MessageEvent<{ buffer: ArrayBuffer; ctx: ParseContext }>) => {
  try {
    self.postMessage({ result: parseWechatExcel(data.buffer, data.ctx) })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
