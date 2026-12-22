import { APP_INTERCEPTOR } from '@nestjs/core';
import { AdminAudit } from './authorization/admin-audit.interceptor';
import { ProfileController } from './users/profile.controller';
import { UsageController } from './usage/usage.controller';
import { AuthorizationModule } from './authorization/authorization.module';
import { GeminiAiModule } from './common/ai/gemini-ai.module';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { OrganizationModule } from './organization/organization.module';
import { UsersModule } from './users/users.module';
import { FormTemplatesModule } from './form-templates/form-templates.module';
import { WorkflowsModule } from './workflows/workflows.module';
import { RequestsModule } from './requests/requests.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    DatabaseModule,
    AuthorizationModule,
    GeminiAiModule,
    AuthModule,
    UsersModule,
    OrganizationModule,
    FormTemplatesModule,
    WorkflowsModule,
    RequestsModule,
    NotificationsModule,
  ],
  controllers: [AppController, ProfileController, UsageController],
  providers: [AppService, { provide: APP_INTERCEPTOR, useClass: AdminAudit }],
})
export class AppModule {}
