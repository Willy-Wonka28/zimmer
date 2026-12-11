export type Message = {
  id: number
  role: 'user' | 'assistant'
  text: string
  status?: string
  phase?: 'fetching' | 'streaming' | 'done'
  chart?: import('./charts').ChartSpec
  decline?: boolean
}
