module.exports = (c) => {
  c.fileCheck = async (requestId, round, name) => {
    const a = await c.db.submissionAttachment.findMany({
      where: { requestId, round },
      include: { attachment: true },
    });
    c.assert.deepEqual(
      a.map((x) => x.attachment.fileName),
      [name],
    );
    const r = await c.get(
      'ha',
      '/requests/' +
        requestId +
        '/submissions/' +
        round +
        '/attachments/' +
        a[0].attachmentId,
    );
    c.assert.equal(Buffer.from(r).toString(), '%PDF-1.4\n' + name + '\n%%EOF');
  };
  const {
    reg,
    assert,
    ft,
    rq,
    api,
    get,
    post,
    patch,
    deny,
    ui,
    field,
    draftForm,
    formBody,
    setup,
    payload,
    submit,
    record,
    note,
    uuid,
  } = c;
  const fields = [
    field(),
    field('diem', 'Điểm', 'NUMBER'),
    field('ngay', 'Ngày', 'DATE', false),
  ];
  const read = (f, k = 'an') =>
    get(k, ft + '/drafts/' + f.id).then((r) => r.data);
  const save = (f, fields, k = 'an') =>
    api(k, 'PUT', ft + '/drafts/' + f.id, {
      name: f.name,
      expectedVersion: f.version,
      fields,
      targetOrganizationalUnitId: c.root,
    });
  const keys = (f) => f.fields.map((x) => x.key);
  const check = async (f, fs) => {
    const v = await read(f);
    assert.deepEqual(
      v.fields.map((x) => [x.key, x.type, x.label, x.isRequired]),
      fs.map((x) => [x.key, x.type, x.label, x.isRequired]),
    );
    return v;
  };
  reg('09-01', async () => {
    const f = await draftForm(fields);
    await check(f, fields);
    await ui('an', '/forms/' + f.id, 'preview', {
      labels: ['Tên', 'Điểm', 'Ngày'],
    });
  });
  reg('09-02', async () => {
    const f = await draftForm(fields);
    const order = [fields[2], ...fields.slice(0, 2)];
    await save(f, order);
    await check(f, order);
    await ui('an', '/forms/' + f.id, 'preview', {
      labels: ['Ngày', 'Tên', 'Điểm'],
    });
  });
  reg('09-03', async () => {
    const f = await draftForm(fields),
      fs = [fields[1], fields[2], fields[0]];
    await save(f, fs);
    const v = await check(f, fs);
    assert.deepEqual(
      (
        await c.db.formField.findMany({
          where: { formTemplateId: f.id, templateVersion: v.version },
          orderBy: { sortOrder: 'asc' },
        })
      ).map((x) => x.key),
      keys(v),
    );
  });
  reg('09-04', async () => {
    const b = formBody([field(), field('ten', 'Số', 'NUMBER')]);
    await deny('an', 'POST', ft, b, 'DUPLICATE_FORM_FIELD_KEY');
    assert.equal(await c.db.formTemplate.count({ where: { code: b.code } }), 0);
  });
  reg('09-05', async () => {
    const fs = [fields[0], fields[2]],
      f = await draftForm(fs);
    await deny(
      'an',
      'PUT',
      ft + '/drafts/' + f.id,
      {
        name: f.name,
        fields: [fs[0], { ...fs[1], key: 'ten' }],
        expectedVersion: f.version,
      },
      'DUPLICATE_FORM_FIELD_KEY',
    );
    await check(f, fs);
    await ui('an', '/forms/' + f.id, 'preview', { labels: ['Tên', 'Ngày'] });
  });
  const score = { ...fields[1], min: 0, max: 10 };
  async function verifyBounds(f) {
    const saved = await c.db.formField.findFirstOrThrow({
      where: { formTemplateId: f.id, templateVersion: f.version, key: 'diem' },
    });
    assert.deepEqual([saved.min, saved.max, saved.isRequired], [0, 10, true]);
    note({
      version: f.version,
      min: saved.min,
      max: saved.max,
      required: saved.isRequired,
    });
  }
  reg('10-01', async () => {
    const f = await draftForm([fields[1]]);
    const url = ft + '/drafts/' + f.id;
    for (const bad of [
      { ...score, min: 11 },
      { ...score, type: 'TEXT' },
      { ...score, max: '10' },
    ])
      await deny('an', 'PUT', url, {
        name: f.name,
        expectedVersion: f.version,
        fields: [bad],
      });
    await ui('an', '/forms/' + f.id, 'bounds');
    const v = await read(f);
    await verifyBounds(v);
    const a = v.fields[0];
    assert.deepEqual([a.min, a.max, a.isRequired], [0, 10, true]);
  });
  [0, 10, 5, undefined, 'abc', -1, 11].forEach((v, i) =>
    reg('10-0' + (i + 2), async () => {
      const { f } = await setup([{}], [score]);
      await verifyBounds(f);
      if (i === 2) {
        await ui('ha', '/requests/new?template=' + f.id, 'value', {
          submitScore: true,
        });
        const rows = await c.db.request.findMany({
          where: { formTemplateId: f.id },
        });
        assert.equal(rows.length, 1);
        const h = rows[0];
        assert.equal(h.currentRound, 1);
        assert.equal(h.formData.values.diem, 5);
        assert.deepEqual(await c.pending(h.id), ['dung']);
        note({
          input: 5,
          requestId: h.id,
          round: h.currentRound,
          assignee: 'dung',
        });
        return;
      }
      const values = v === undefined ? {} : { diem: v },
        requestId = uuid();
      const r = await api(
        'ha',
        'POST',
        rq + '/submit',
        { ...payload(f, values), requestId },
        { raw: true },
      );
      note({ input: values, status: r.status, requestId });
      if (i < 3) {
        assert(r.status >= 200 && r.status < 300);
        const h = await record(requestId);
        assert.equal(h.currentRound, 1);
        assert.equal(h.formData.values.diem, v);
        assert.deepEqual(await c.pending(requestId), ['dung']);
      } else {
        assert.equal(r.status, 400);
        assert.match(JSON.stringify(r.body), /diem|Điểm/);
        note(r.body);
        assert.equal(
          await c.db.requestSubmission.count({ where: { requestId } }),
          0,
        );
        assert.equal((await c.tasks(requestId, null)).length, 0);
      }
    }),
  );
  const submitForm = (f, k = 'mai') =>
    post(k, ft + '/drafts/' + f.id + '/submit', { expectedVersion: f.version });
  const fresh = async () => {
    const f = await draftForm(fields, 'mai');
    await submitForm(f);
    return c.db.formTemplate.findUniqueOrThrow({ where: { id: f.id } });
  };
  const review = (f, decision = 'APPROVE', comment) => ({
    decision,
    expectedVersion: f.version,
    expectedSubmittedAt: f.submittedAt.toISOString(),
    comment,
  });
  const state = (id) => c.db.formTemplate.findUniqueOrThrow({ where: { id } });
  reg('11-01', async () => {
    const fs = [fields[0], fields[2]],
      f = await draftForm(fs);
    await check(f, fs);
    assert.equal((await state(f.id)).status, 'DRAFT');
    await ui('an', '/forms/' + f.id, 'preview', { labels: ['Tên', 'Ngày'] });
  });
  reg('11-02', async () => {
    const f = await fresh();
    assert.equal(f.status, 'PENDING_REVIEW');
    const q = await get('lan', ft + '/review-queue');
    assert.equal(q.data.filter((x) => x.id === f.id).length, 1);
  });
  reg('11-03', async () => {
    const f = await draftForm(fields, 'mai');
    const out = await Promise.allSettled([submitForm(f), submitForm(f)]);
    assert.equal(out.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await state(f.id)).status, 'PENDING_REVIEW');
  });
  for (const i of [4, 5])
    reg('11-0' + i, async () => {
      const f = i === 4 ? await draftForm(fields) : await fresh();
      assert(
        !(await get('ha', ft + '/active')).data.some((t) => t.id === f.id),
      );
      await deny('ha', 'POST', rq + '/submit', {
        ...payload(f, { ten: 'Hà', diem: 2 }),
        requestId: uuid(),
      });
      assert.equal(
        await c.db.request.count({ where: { formTemplateId: f.id } }),
        0,
      );
    });
  const returned = async () => {
    const f = await fresh();
    await post(
      'lan',
      ft + '/' + f.id + '/review',
      review(f, 'RETURN', 'Bổ sung ngày chi'),
    );
    return read(f, 'mai');
  };
  reg('12-01', async () => {
    const f = await returned();
    assert.equal(f.status, 'RETURNED');
    assert.equal(f.reviewComment, 'Bổ sung ngày chi');
    const list = (await get('mai', ft + '/drafts')).data.find(
      (a) => a.id === f.id,
    );
    note({
      reviewComment: f.reviewComment,
      library: list?.reviewComment ?? null,
    });
    assert.equal(list?.reviewComment, f.reviewComment);
    await ui('mai', '/forms?status=RETURNED', 'comment', {
      templateName: f.name,
      review: 'Bổ sung ngày chi',
    });
    await save(f, [...fields, field('ngay_chi', 'Ngày chi', 'DATE')], 'mai');
    assert(keys(await read(f, 'mai')).includes('ngay_chi'));

    // A returned revision must keep the published template active.
    const { f: active } = await setup();
    const path = ft + '/manage/' + active.id + '/working-draft';
    const d = (await post('an', path, { expectedBaseVersion: active.version }))
      .data;
    const updated = (
      await api('an', 'PUT', path, {
        name: active.name,
        fields: [field(), field('ngay_chi', 'Ngày chi', 'DATE')],
        expectedVersion: d.version,
      })
    ).data;
    await post('an', path + '/submit', { expectedVersion: updated.version });
    const queued = (await get('lan', ft + '/review-queue/' + active.id)).data;
    const comment = 'Kiểm tra lại bản chỉnh sửa';
    await post('lan', ft + '/' + active.id + '/review', {
      decision: 'RETURN',
      expectedVersion: queued.version,
      expectedSubmittedAt: queued.submittedAt,
      comment,
    });
    const revision = (await get('an', ft + '/manage')).data.find(
      (a) => a.id === active.id,
    );
    assert.equal(revision.status, 'ACTIVE');
    assert.equal(revision.workingDraft.status, 'RETURNED');
    assert.equal(revision.reviewComment, comment);
    await ui(
      'an',
      '/forms?status=RETURNED&search=' + encodeURIComponent(active.name),
      'revision-comment',
      {
        templateName: active.name,
        review: comment,
      },
    );
  });
  reg('12-02', async () => {
    const f = await returned();
    await save(f, [...fields, field('ngay_chi', 'Ngày chi', 'DATE')], 'mai');
    await submitForm(await read(f, 'mai'));
    const d = (await get('lan', ft + '/review-queue/' + f.id)).data;
    assert(keys(d).includes('ngay_chi'));
    assert.equal((await state(f.id)).status, 'PENDING_REVIEW');
  });
  reg('12-03', async () => {
    const f = await fresh();
    await deny('lan', 'POST', ft + '/' + f.id + '/review', review(f, 'RETURN'));
    assert.equal((await state(f.id)).status, 'PENDING_REVIEW');
  });
  reg('12-04', async () => {
    const f = await fresh();
    const r = await post('lan', ft + '/' + f.id + '/review', review(f));
    assert.equal(r.code, 'FORM_TEMPLATE_APPROVED');
    assert.equal((await state(f.id)).status, 'ACTIVE');
  });
  reg('12-05', async () => {
    const f = await fresh();
    await deny('ha', 'POST', ft + '/' + f.id + '/review', review(f));
    assert.equal((await state(f.id)).status, 'PENDING_REVIEW');
  });
  reg('12-06', async () => {
    const f = await draftForm(fields, 'mai');
    await deny('mai', 'POST', ft + '/drafts/' + f.id + '/publish', {
      expectedVersion: f.version,
    });
    assert.equal((await state(f.id)).status, 'DRAFT');
  });
  c.v2 = async (f, newFields = [field('ten_moi', 'Dự toán')]) => {
    const path = ft + '/manage/' + f.id + '/working-draft';
    const d = (await post('an', path, { expectedBaseVersion: f.version })).data;
    const updated = (
      await api('an', 'PUT', path, {
        name: f.name,
        expectedVersion: d.version,
        fields: newFields,
      })
    ).data;
    await post('an', path + '/publish', { expectedVersion: updated.version });
    assert.equal((await state(f.id)).version, 2);
  };
  const initial = async (file) => {
    const { f } = await setup([{}], [field('ten', 'Chi phí')]);
    const id = await submit(f, { ten: '500' }, 'ha', file);
    return { f, id };
  };
  reg('13-01', async () => {
    const { f, id } = await initial();
    await c.v2(f);
    const h = await record(id);
    assert.equal(h.formData.template.fields[0].label, 'Chi phí');
    assert.equal(h.formData.values.ten, '500');
    assert.equal(
      (
        await c.db.formField.findFirst({
          where: { formTemplateId: f.id, templateVersion: 2 },
        })
      ).label,
      'Dự toán',
    );
    await ui('ha', rq + '/' + id, 'history', { text: 'Chi phí' });
  });
  reg('13-02', async () => {
    const { f, id } = await initial('a.pdf');
    await c.v2(f);
    await c.fileCheck(id, 1, 'a.pdf');
  });
  reg('13-03', async () => {
    const { f } = await initial();
    await c.v2(f);
    const base = ft + '/manage/' + f.id;
    await get('an', base + '/history');
    for (const v of [1, 2]) {
      const r = await get('an', base + '/revisions/' + v);
      assert.equal(r.data.fields[0].key, v === 1 ? 'ten' : 'ten_moi');
    }
  });
  for (const i of [4, 5, 6])
    reg('13-0' + i, async () => {
      const { f, id } = await initial('a.pdf');
      await patch('an', ft + '/' + f.id + '/deactivate');
      assert.equal((await state(f.id)).status, 'INACTIVE');
      if (i === 4) {
        await deny('ha', 'POST', rq + '/submit', {
          ...payload(f),
          requestId: uuid(),
        });
        assert.equal(
          await c.db.request.count({ where: { formTemplateId: f.id } }),
          1,
        );
      }
      if (i === 5) {
        assert(
          !(await get('ha', ft + '/active')).data.some((t) => t.id === f.id),
        );
        await ui('ha', rq + '/' + id, 'history', { text: 'Chi phí' });
      }
      if (i === 6) {
        const a = await c.db.requestAttachment.findFirstOrThrow({
          where: { requestId: id },
        });
        for (const suffix of ['', '/attachments/' + a.id])
          await deny('tuan', 'GET', rq + '/' + id + '/submissions/1' + suffix);
      }
    });
};
