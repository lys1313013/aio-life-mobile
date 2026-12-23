import { request } from '../../../services/domains/session-guard.ts'

export type McpTool = {
  name: string
  description?: string
  inputSchema?: Record<string, any>
}

export const fetchTools = () => request<McpTool[]>('/mcp/tools')
export const callTool = (name:string,args:Record<string,any>) => request<any>('/mcp/tools/call','POST',{name,arguments:args})
