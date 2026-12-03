import { describe, expect, it } from 'vitest'
import { qualityFrom } from './quality'

const samples = (count: number, ms: number) => Array.from({ length: count }, () => ms)

describe('qualityFrom', () => {
  it('keeps high quality when 60 fps holds over 120 samples', () => {
    expect(qualityFrom(samples(120, 16.7))).toBe('high')
  })

  it('drops to low quality when 30 fps holds over 120 samples', () => {
    expect(qualityFrom(samples(120, 33))).toBe('low')
  })

  it('stays low when there are too few samples to judge', () => {
    expect(qualityFrom(samples(10, 16.7))).toBe('low')
  })

  it('treats exactly 40 fps (25 ms) as high', () => {
    expect(qualityFrom(samples(120, 25))).toBe('high')
  })
})
