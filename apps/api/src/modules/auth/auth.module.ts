import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './services/auth.service';
import { LoginAttemptService } from './services/login-attempt.service';
import { ReauthService } from './services/reauth.service';
import { PasswordService } from './services/password.service';
import { PasswordChangeService } from './services/password-change.service';
import { TokenService } from './services/token.service';
import { GoogleAuthService } from './services/google-auth.service';
import { VerificationService } from './services/verification.service';
import { EMAIL_SERVICE } from './services/email.service';
import { createEmailService } from './services/email-provider';
import { JwtStrategy } from './strategies/jwt.strategy';

/** Auth module — register/login/refresh/logout, JWT (access + rotating hashed refresh), guards, email verify + password reset/change. */
@Module({
  imports: [PassportModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    LoginAttemptService,
    ReauthService,
    PasswordService,
    PasswordChangeService,
    TokenService,
    GoogleAuthService,
    VerificationService,
    { provide: EMAIL_SERVICE, inject: [ConfigService], useFactory: createEmailService },
    JwtStrategy,
  ],
  exports: [TokenService, ReauthService, EMAIL_SERVICE],
})
export class AuthModule {}
