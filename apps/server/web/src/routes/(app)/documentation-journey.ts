export interface DocumentationJourneyStep {
  action: 'click' | 'fill' | 'expect-url'
  anchor?: string
  value?: string
}

export interface DocumentationJourney {
  id: string
  route: string
  source: string
  steps: DocumentationJourneyStep[]
}
