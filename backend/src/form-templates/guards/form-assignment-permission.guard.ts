import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/auth-session';
import { readActorAssignmentId } from '../../authorization/assignment-context';
import { AuthorizationRepository } from '../../authorization/authorization.repository';

abstract class FormAssignmentPermissionGuard implements CanActivate {
  constructor(
    private readonly authorization: AuthorizationRepository,
    private readonly access: 'own-draft' | 'FORM_CREATE',
    private readonly deniedMessage: string,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const actorAssignmentId = readActorAssignmentId(request);
    // Personal drafts allow active employees. Calling the AI provider requires an explicit grant.
    const allowed =
      this.access === 'own-draft'
        ? await this.authorization.isActiveAssignmentForUser(
            request.authUser.id,
            actorAssignmentId,
          )
        : await this.authorization.hasPermissionOnOwnAssignment(
            request.authUser.id,
            actorAssignmentId,
            this.access,
          );

    if (!allowed) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message: this.deniedMessage,
      });
    }

    request.actorAssignmentId = actorAssignmentId;
    return true;
  }
}

@Injectable()
export class FormCreateGuard extends FormAssignmentPermissionGuard {
  constructor(authorization: AuthorizationRepository) {
    super(authorization, 'own-draft', 'Bạn không có quyền tạo mẫu biểu.');
  }
}

@Injectable()
export class AiFormDraftGuard extends FormAssignmentPermissionGuard {
  constructor(authorization: AuthorizationRepository) {
    super(
      authorization,
      'FORM_CREATE',
      'Bạn chưa có quyền tạo biểu mẫu bằng AI.',
    );
  }
}

@Injectable()
export class FormUpdateGuard extends FormAssignmentPermissionGuard {
  constructor(authorization: AuthorizationRepository) {
    super(authorization, 'own-draft', 'Bạn không có quyền chỉnh sửa mẫu biểu.');
  }
}
