import { evaluateWorkflowConditions } from './workflow-conditions';
it('distinguishes above and at least ten million at the exact boundary', () => {
  for (const amount of [9999999, 10000000, 10000001]) {
    for (const operator of ['GT', 'GTE']) {
      expect(
        evaluateWorkflowConditions(
          [{ fieldKey: 'amount', operator, value: 10000000 }],
          'ALL',
          [{ key: 'amount', type: 'NUMBER', options: [] }],
          { amount },
        ),
      ).toMatchObject({
        kind: 'evaluated',
        matched: operator === 'GT' ? amount > 10000000 : amount >= 10000000,
      });
    }
  }
});
