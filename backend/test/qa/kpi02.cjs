const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({
  ui,
  assert,
  buy,
  db,
  forms,
  record,
  ids,
  rounds,
  pending,
}) => {
  const inputs = Array.from({ length: 10 }, (_, i) =>
    buy(
      'Máy in QA ' + (i + 1),
      4200000 + i * 100000,
      'Trang bị phòng họp số ' + (i + 1),
    ),
  );
  const where = {
    formTemplateId: forms.MUA_SAM.id,
    requesterAssignmentId: ids.ha,
  };
  const before = await db.request.count({ where });
  await ui('ha', '/requests', 'kpi02', { inputs });
  const dir = process.env.QA_DIR;
  const resultFile = path.join(dir, 'kpi02.json');
  const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  const rows = result.samples;
  assert.equal(rows.length, inputs.length);
  assert.equal(new Set(rows.map((s) => s.id)).size, inputs.length);
  assert.equal(await db.request.count({ where }), before + inputs.length);
  for (const [i, s] of rows.entries()) {
    const r = await record(s.id);
    assert.equal(r.formTemplateId, where.formTemplateId);
    assert.equal(r.requesterAssignmentId, ids.ha);
    assert.equal(r.status, 'PENDING');
    assert.equal(r.currentRound, 1);
    const submissions = await rounds(r.id);
    assert.equal(submissions.length, 1);
    for (const [k, v] of Object.entries(inputs[i]))
      assert.equal(submissions[0].formData.values[k], v);
    assert.deepEqual(await pending(s.id), ['dung']);
    assert(
      s.ms >= s.responseMs && s.responseMs >= s.filledMs && s.filledMs > 0,
    );
    s.db = {
      status: r.status,
      round: r.currentRound,
      submissions: submissions.length,
      submittedAt: r.submittedAt,
      managerMatched: true,
    };
  }
  result.meanMs = rows.reduce((sum, s) => sum + s.ms, 0) / rows.length;
  result.thresholdMs = 300000;
  result.pass = result.meanMs <= result.thresholdMs;
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 2));
  assert(result.pass);
};
