import type { ExhibitDraft } from '../../shared/types'

export interface ReviewIssue {
  level: 'error' | 'warning'
  message: string
}

export interface ReviewRequest {
  text: string
  instruction?: string
  draft?: ExhibitDraft
}

export interface ReviewResponse {
  draft: ExhibitDraft
  issues: ReviewIssue[]
  summary: string
}

export const MAX_TEXT = 12000
export const MAX_INSTRUCTION = 1000
