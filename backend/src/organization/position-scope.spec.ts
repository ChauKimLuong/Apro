import { positionFitsUnit } from './position-scope';

describe('Position eligibility for employee assignments', () => {
  const company = { id: 'company', type: 'COMPANY' } as const;
  const hr = { id: 'hr', type: 'DEPARTMENT' } as const;
  const technology = { id: 'technology', type: 'DEPARTMENT' } as const;

  it('limits executives to company units, even for legacy positions without a scope', () => {
    const director = { type: 'EXECUTIVE', organizationalUnitId: null } as const;
    expect(positionFitsUnit(director, company)).toBe(true);
    expect(positionFitsUnit(director, hr)).toBe(false);
    expect(
      positionFitsUnit({ ...director, organizationalUnitId: hr.id }, hr),
    ).toBe(false);
  });

  it('keeps a scoped job in its own unit and allows shared staff positions', () => {
    const officer = { type: 'STAFF', organizationalUnitId: hr.id } as const;
    expect(positionFitsUnit(officer, hr)).toBe(true);
    expect(positionFitsUnit(officer, technology)).toBe(false);
    expect(positionFitsUnit(officer, company)).toBe(false);
    expect(
      positionFitsUnit({ ...officer, organizationalUnitId: null }, technology),
    ).toBe(true);
  });
});
