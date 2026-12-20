module.exports = (c) => {
  const { reg, forms, submit, finish, assert, ui, buy, trip, leave } = c;
  async function check(form, v, route, text) {
    const id = await submit(forms[form], v);
    assert.equal(await finish(id), route);
    const history = await c.runs(id);
    assert(
      history.every(
        (r) =>
          r.status ===
          (route.includes(r.step.stepIndex) ? 'APPROVED' : 'SKIPPED'),
      ),
    );
    const actors = (await c.tasks(id, 'APPROVED')).map((t) =>
      c.keyOf(t.assigneeAssignmentId),
    );
    assert.equal(actors[0], 'dung');
    if (route === '134')
      assert.deepEqual(actors.slice(1, 3).sort(), ['quan', 'tram']);
    if (route.includes('2'))
      assert(
        (form === 'NGHI_PHEP' ? ['lan', 'mai'] : ['tram', 'huy']).includes(
          actors[1],
        ),
      );
    if (route.length === 3) assert(['minh', 'van'].includes(actors.at(-1)));
    if (text) await ui('ha', '/requests/' + id, 'history', { text });
  }
  const purchase = (n, t) =>
    check(
      'MUA_SAM',
      buy('Máy in', n, 'Trang bị phòng họp'),
      n < 5000000 ? '12' : '134',
      t,
    );
  const holiday = (n, t) =>
    check(
      'NGHI_PHEP',
      leave(n, 'Thăm gia đình'),
      n < 3 ? '1' : n < 5 ? '12' : '123',
      t,
    );
  reg('40-01', () => purchase(5000000, 'Máy in'));
  reg('40-02', () => holiday(5, 'Thăm gia đình'));
  reg('40-03', () =>
    check('CONG_TAC', trip('Seoul', 2000000, 'Nước ngoài'), '123', 'Seoul'),
  );
  reg('40-04', async () => {
    for (const n of [4999999, 5000000]) await purchase(n);
  });
  reg('40-05', async () => {
    for (const n of [2, 3, 4, 5]) await holiday(n);
  });
  reg('40-06', async () => {
    for (const n of [9999999, 10000000])
      await check('CONG_TAC', trip('Hà Nội', n), n < 10000000 ? '12' : '123');
  });
};
