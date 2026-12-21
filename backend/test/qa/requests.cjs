module.exports = (c) => {
  const {
    reg,
    assert,
    setup,
    field,
    draft,
    submit,
    edit,
    sendDraft,
    record,
    api,
    get,
    post,
    deny,
    decide,
    ui,
    status,
    pending,
    tasks,
    runs,
    patch,
  } = c;
  const path = (id) => '/requests/' + id,
    v = (n = 100) => ({ so_tien: n }),
    make = () => setup(undefined, [field('so_tien', 'Số tiền', 'NUMBER')]);
  const rounds = (c.rounds = (requestId) =>
    c.db.requestSubmission.findMany({
      where: { requestId },
      orderBy: { round: 'asc' },
    }));
  const count = async (id, n = 0, t = 0) => {
    assert.equal((await rounds(id)).length, n);
    assert.equal((await tasks(id, null)).length, t);
  };
  const version = async (id) => ({
    expectedDraftVersion: (await record(id)).draftVersion,
  });
  let other;
  c.second = async () => {
    if (!other) {
      const { organizationalUnitId, positionId } =
        await c.db.employeeAssignment.findUnique({ where: { id: c.ids.tuan } });
      await post('an', '/employee-assignments/concurrent', {
        organizationalUnitId,
        positionId,
        userId: c.users.ha,
      });
      other = (
        await c.db.employeeAssignment.findFirstOrThrow({
          where: { userId: c.users.ha, id: { not: c.ids.ha } },
        })
      ).id;
    }
    return other;
  };
  const draw = async (values = v()) => draft((await make()).f, values);
  reg('20-01', async () => {
    const { f } = await make(),
      id = await draft(f, {});
    await status(id, 'DRAFT');
    await count(id);
    assert.equal((await record(id)).formData.values.so_tien ?? '', '');
    await ui('ha', path(id), 'draft', { text: f.name });
  });
  for (let i = 2; i <= 5; i++)
    reg('20-0' + i, async () => {
      const id = await draw(),
        p = path(id) + '/draft',
        b = await version(id);
      if (i === 3) {
        await deny('ha', 'GET', p, undefined, null, {
          actor: await c.second(),
        });
        assert(JSON.stringify(await get('ha', p)).includes('100'));
        return;
      }
      const save = (n) =>
        api('ha', 'PATCH', p, { ...b, values: v(n) }, { raw: true });
      let winner = 200;
      if (i === 2) await edit(id, v(200));
      else {
        const r =
          i === 4
            ? [await save(200), await save(300)]
            : await Promise.all([save(200), save(300)]);
        assert.equal(r.filter((x) => x.status === 200).length, 1);
        assert.equal(
          r.find((x) => x.status !== 200).body.code,
          'REQUEST_DRAFT_CHANGED',
        );
        winner = r[0].status === 200 ? 200 : 300;
      }
      const h = await record(id);
      assert.equal(h.draftVersion, b.expectedDraftVersion + 1);
      assert.equal(h.formData.values.so_tien, winner);
      await count(id);
      if (i === 4) await ui('ha', path(id), 'reload', { value: '200' });
    });
  const pinned = async (id, w, n) => {
    const h = await record(id);
    assert.equal(h.currentRound, n);
    assert.equal(h.workflowId, w.id);
    assert.equal(h.templateVersion, 1);
    assert.equal((await rounds(id)).length, n);
    await status(id, 'PENDING');
    assert.deepEqual(await pending(id), ['dung']);
  };
  reg('21-01', async () => {
    const { f, w } = await make(),
      id = await draft(f, v());
    await sendDraft(id);
    await pinned(id, w, 1);
    assert.equal((await rounds(id))[0].formData.values.so_tien, 100);
  });
  reg('21-02', async () => {
    const { f } = await setup(),
      id = await submit(f, { ten: 'Tạm ứng' }, 'ha', 'a.pdf');
    await c.fileCheck(id, 1, 'a.pdf');
    await ui('ha', path(id), 'file', { text: 'Tạm ứng', also: 'a.pdf' });
  });
  const twice = async (id, n) => {
    const b = await version(id),
      r = await Promise.all(
        [1, 2].map(() =>
          api('ha', 'POST', path(id) + '/submit', b, { raw: true }),
        ),
      );
    assert.equal(r.filter((x) => x.status < 300).length, 1);
    assert(r.some((x) => [400, 409].includes(x.status)));
    await count(id, n, n);
    assert.equal((await record(id)).currentRound, n);
  };
  reg('21-03', async () => twice(await draw(), 1));
  for (let i = 4; i <= 6; i++)
    reg('21-0' + i, async () => {
      const { f } = await make(),
        id = await draft(f, i === 4 ? {} : v());
      if (i === 6) await c.v2(f);
      await deny('ha', 'POST', path(id) + '/submit', {
        ...(await version(id)),
        ...(i === 5 ? { values: v('abc') } : {}),
      });
      await get('ha', path(id) + '/draft');
      await status(id, 'DRAFT');
      await count(id);
    });
  for (let i = 1; i <= 5; i++)
    reg('22-0' + i, async () => {
      const { f, w } = await make(),
        id = await submit(f, v(), 'ha', 'a.pdf'),
        p = path(id);
      await decide(id, 'dung', 'request-revision', 'Sai số tiền');
      if (i === 5) {
        await deny('ha', 'POST', p + '/submit', await version(id), null, {
          actor: await c.second(),
        });
        await status(id, 'NEEDS_REVISION');
        await count(id, 1, 1);
        return;
      }
      if (i === 2) {
        await c.copyWorkflow(w);
        await c.v2(f);
      }
      await edit(id, v(200));
      if (i === 3) return twice(id, 2);
      if (i !== 2) {
        const a = (
          await c.db.submissionAttachment.findFirst({
            where: { requestId: id },
          })
        ).attachmentId;
        await api('ha', 'DELETE', p + '/attachments/' + a, await version(id));
        await api('ha', 'POST', p + '/attachments', await version(id), {
          file: 'b.pdf',
        });
      }
      await sendDraft(id);
      await pinned(id, w, 2);
      const rs = await rounds(id);
      assert.equal(rs[1].formData.values.so_tien, 200);
      if (i === 1) {
        await c.fileCheck(id, 2, 'b.pdf');
        await ui('ha', p, 'revision', { text: 'b.pdf' });
      }
      if (i === 4) {
        await get('ha', p + '/submissions/1');
        assert.equal(rs[0].formData.values.so_tien, 100);
        await c.fileCheck(id, 1, 'a.pdf');
        assert.equal(
          (await tasks(id, 'REVISION_REQUESTED'))[0].decisionComment,
          'Sai số tiền',
        );
      }
    });
  for (let i = 1; i <= 5; i++)
    reg('23-0' + i, async () => {
      const { f } = await setup(
          i === 2 ? [{ who: ['lan', 'mai'] }] : undefined,
        ),
        id = await draft(f),
        p = path(id) + '/cancel';
      if (i > 1) await sendDraft(id);
      if (i === 4) await decide(id, 'dung');
      const b = { expectedStatus: [1, 5].includes(i) ? 'DRAFT' : 'PENDING' },
        before = await tasks(id, null);
      if (i < 3) {
        await patch('ha', p, b);
        await status(id, 'CANCELLED');
        await count(id, i - 1, 2 * (i - 1));
        assert(!(await runs(id)).some((r) => r.status === 'RUNNING'));
        assert.equal((await pending(id)).length, 0);
      } else {
        await deny(i === 3 ? 'tuan' : 'ha', 'PATCH', p, b);
        await status(id, i === 4 ? 'APPROVED' : 'PENDING');
        assert.deepEqual(await tasks(id, null), before);
        await count(id, 1, 1);
      }
    });
};
