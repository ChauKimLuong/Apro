import { Test } from '@nestjs/testing';
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';

it('TC-US-02-16 | Playwright: đăng xuất rồi mở lại dashboard', async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  try {
    await app.listen(0, '127.0.0.1');
    const [target] = await app.get(DatabaseService).$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f01');
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/logout-f01.mjs'],
      {
        cwd: resolve(__dirname, '../../frontend'),
        timeout: 150000,
        env: {
          ...process.env,
          NODE_ENV: 'development',
          NEXT_TELEMETRY_DISABLED: '1',
          APRO_ENV: 'qa',
          APRO_API_URL: await app.getUrl(),
        },
      },
    );
    expect(stdout).toContain('TC-US-02-16 PASS');
  } finally {
    await app.close();
  }
}, 180000);
