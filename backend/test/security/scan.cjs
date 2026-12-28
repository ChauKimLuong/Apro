// Scan source eligible for Git plus reachable local history. Publish metadata only.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
process.chdir(root);
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const binary = process.env.GITLEAKS_BIN || 'gitleaks';
const version = execFileSync(binary, ['version'], { encoding: 'utf8' }).trim();
const sha = git('rev-parse', 'HEAD').trim();
const files = git(
  'ls-files',
  '--cached',
  '--others',
  '--exclude-standard',
  '-z',
)
  .split('\0')
  .filter((f) => f && fs.existsSync(f))
  .sort();
const report = path.resolve('backend/reports/qa/security-' + Date.now());
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'apro-scan-'));
const tree = path.join(temp, 'snapshot');
const write = (n, x) =>
  fs.writeFileSync(path.join(report, n + '.json'), JSON.stringify(x, null, 2));
fs.mkdirSync(report, { recursive: true });
console.log(report);
try {
  const digest = crypto.createHash('sha256');
  for (const file of files) {
    if (!fs.lstatSync(file).isFile())
      throw Error('Expected regular file: ' + file);
    const dest = path.join(tree, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(file, dest);
    digest
      .update(file + '\0')
      .update(
        crypto.createHash('sha256').update(fs.readFileSync(dest)).digest(),
      );
  }
  const data = {
    version,
    sha,
    started: new Date(),
    files: files.length,
    treeHash: digest.digest('hex'),
    commits: Number(git('rev-list', '--count', '--all')),
    shallow: git('rev-parse', '--is-shallow-repository').trim() === 'true',
    scans: [],
  };
  write('files', files);
  // The project README no longer contains the upstream Nest starter badge.
  // Require an exact match against the installed package docs, even for history.
  const upstreamBadge = (folder) => {
    const name = fs
      .readdirSync(folder)
      .find((n) => n.toLowerCase() === 'readme.md');
    if (!name) return undefined;
    return fs
      .readFileSync(path.join(folder, name), 'utf8')
      .split(/\r?\n/)
      .find((line) =>
        line.startsWith(
          '[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/',
        ),
      );
  };
  const nest = path.join(root, 'backend/node_modules/@nestjs');
  const badge = upstreamBadge(path.join(nest, 'common'));
  const comparisons = ['common', 'core', 'platform-express', 'testing'].map(
    (pkg) => {
      const folder = path.join(nest, pkg);
      return {
        package: '@nestjs/' + pkg,
        version: require(path.join(folder, 'package.json')).version,
        identical: Boolean(badge && upstreamBadge(folder) === badge),
      };
    },
  );
  write('upstream', comparisons);
  const env = { ...process.env };
  delete env.GITLEAKS_CONFIG;
  delete env.GITLEAKS_CONFIG_TOML;
  for (const mode of ['dir', 'git']) {
    const output = path.join(temp, mode + '.json');
    const args = [
      mode,
      '--no-banner',
      '--no-color',
      '--redact=100',
      '--exit-code=42',
      '--ignore-gitleaks-allow',
      '--gitleaks-ignore-path',
      temp,
      '--report-format=json',
      '--report-path',
      output,
    ];
    if (mode === 'git')
      args.push(
        '--log-opts=--all --full-history --diff-merges=first-parent',
        root,
      );
    else args.push(tree);
    const res = spawnSync(binary, args, {
      env,
      cwd: temp,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    if (
      ![0, 42].includes(res.status) ||
      !fs.existsSync(output) ||
      /\b(?:ERR|WRN(?! leaks found:))\b/.test(res.stderr)
    )
      throw Error('Scan incomplete ' + mode + ' ' + res.status);
    const findings = JSON.parse(fs.readFileSync(output, 'utf8')).map((x) => ({
      rule: x.RuleID,
      file: x.File.replaceAll('\\', '/').replace(
        tree.replaceAll('\\', '/') + '/',
        '',
      ),
      line: x.StartLine,
      commit: x.Commit,
    }));
    for (const row of findings) {
      if (
        row.file === 'backend/README.md' &&
        badge &&
        row.rule === 'generic-api-key'
      ) {
        const file =
          mode === 'dir'
            ? fs.readFileSync(path.join(tree, row.file), 'utf8')
            : git('show', row.commit + ':' + row.file);
        row.identicalToNestBadge =
          file.split(/\r?\n/)[row.line - 1] === badge &&
          comparisons.every((p) => p.identical);
      }
    }
    write(mode, findings);
    data.scans.push({
      mode,
      exit: res.status,
      count: findings.length,
      stats: res.stderr
        .split('\n')
        .filter((x) => /commits scanned|scanned ~|leaks found/.test(x))
        .map((x) => x.trim()),
    });
    console.log(mode, findings.length);
    if (findings.length) process.exitCode = 42;
  }
  data.finished = new Date();
  write('scan', data);
} finally {
  for (const file of ['git.json', 'dir.json'])
    fs.rmSync(path.join(temp, file), { force: true });
  if (path.dirname(tree) === temp && path.basename(tree) === 'snapshot')
    fs.rmSync(tree, { recursive: true, force: true });
  fs.rmdirSync(temp);
}
