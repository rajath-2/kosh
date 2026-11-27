import { summaryNeedsPick } from '../BillSplitService';

describe('summaryNeedsPick', () => {
  const base = { loading: false, candidateCount: 0, originalId: null, noneChosen: false };
  it('blocks while candidates are loading', () => expect(summaryNeedsPick({ ...base, loading: true })).toBe(true));
  it('blocks until a candidate or none is chosen', () => {
    expect(summaryNeedsPick({ ...base, candidateCount: 2 })).toBe(true);
    expect(summaryNeedsPick({ ...base, candidateCount: 2, originalId: 'a' })).toBe(false);
    expect(summaryNeedsPick({ ...base, candidateCount: 2, noneChosen: true })).toBe(false);
  });
  it('does not block with no candidates', () => expect(summaryNeedsPick(base)).toBe(false));
});
