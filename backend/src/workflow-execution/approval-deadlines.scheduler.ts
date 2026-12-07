import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ApprovalDeadlinesService } from './approval-deadlines.service';

@Injectable()
export class ApprovalDeadlinesScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ApprovalDeadlinesScheduler.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly deadlines: ApprovalDeadlinesService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;

    const tick = () => {
      if (this.running) return;
      this.running = this.deadlines
        .run()
        .catch((error: unknown) =>
          this.logger.error('Không thể kiểm tra thời hạn duyệt.', error),
        )
        .finally(() => {
          this.running = undefined;
        });
    };
    this.timer = setInterval(tick, 60_000).unref();
    tick();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }
}
