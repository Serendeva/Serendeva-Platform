import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './services/auth.service';
import { PasswordService } from './services/password.service';
import { TokenService } from './services/token.service';
import { GoogleAuthService } from './services/google-auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

/** Auth module — register/login/refresh/logout, JWT (access + rotating hashed refresh), guards. */
@Module({
  imports: [PassportModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, TokenService, GoogleAuthService, JwtStrategy],
  exports: [TokenService],
})
export class AuthModule {}
