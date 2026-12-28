import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Logger,
} from '@nestjs/common';
import { concatMap } from 'rxjs';
import { DatabaseService } from '../database/database.service';
import type { AuthenticatedRequest } from '../auth/auth-session';
@Injectable()
export class AdminAudit implements NestInterceptor {
  constructor(private db: DatabaseService) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const r = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const actor = r.actorAssignmentId;
    const group = r.path.split('/')[1];
    const labels: Record<string, string> = {
      users: 'Tài khoản',
      organization: 'Cơ cấu tổ chức',
      'employee-assignments': 'Phân công và quyền',
      'system-roles': 'Vai trò',
    };
    if (
      !actor ||
      !labels[group] ||
      !['POST', 'DELETE', 'PATCH', 'PUT'].includes(r.method)
    )
      return next.handle();
    return next.handle().pipe(
      concatMap(async (result: unknown) => {
        const body: unknown = r.body;
        const details = {
          action: labels[group],
          operation: r.method,
          path: r.path,
          status:
            body &&
            typeof body === 'object' &&
            'status' in body &&
            typeof body.status === 'string'
              ? body.status
              : null,
        };
        await this.db.auditLog
          .create({
            data: {
              actorAssignmentId: actor,
              eventType: 'ADMIN_CHANGE',
              details,
            },
          })
          .catch(() =>
            Logger.error('Không ghi được sự kiện quản trị ' + group),
          );
        return result;
      }),
    );
  }
}
