import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { PasswordService } from './services/password.service';
import { TokenService } from './services/token.service';
import { JwtStrategy } from './strategies/jwt.strategy';

/** Auth module — JWT (access + rotating hashed refresh), guards, strategies. */
@Module({
  imports: [PassportModule],
  providers: [PasswordService, TokenService, JwtStrategy],
  exports: [PasswordService, TokenService],
})
export class AuthModule {}
