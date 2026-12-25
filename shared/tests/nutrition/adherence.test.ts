import { describe, it, expect } from 'vitest'
import { distinctLoggedDates } from '../../src/domain/nutrition/adherence'

describe('distinctLoggedDates', () => {
  it('returns unique date strings from a flat list of entries', () => {
    const entries = [
      { date: '2026-05-22' }, { date: '2026-05-22' }, { date: '2026-05-23' },
    ]
    expect(distinctLoggedDates(entries)).toEqual(['2026-05-22', '2026-05-23'])
  })
})
