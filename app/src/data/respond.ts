export type Message = {
  id: number
  role: 'user' | 'assistant'
  text: string
  status?: string
  phase?: 'fetching' | 'streaming' | 'done'
  chart?: import('./charts').ChartSpec
  alternativeMessage?: string
  decline?: boolean
}
