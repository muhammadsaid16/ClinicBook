import { Body, Controller, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../common/types.js';
import { AuthService } from './auth.service.js';
import { REFRESH_COOKIE, clearAuthCookies, readCookie, setAuthCookies } from './auth-cookies.js';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
} from './dto/auth.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register a patient account' })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.authService.register(dto);
    setAuthCookies(response, result);
    const { accessToken: _accessToken, refreshToken: _refreshToken, ...body } = result;
    return body;
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login and set HttpOnly access and refresh cookies' })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.authService.login(dto);
    setAuthCookies(response, result);
    return { user: result.user };
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh cookie and issue a new access cookie' })
  async refresh(
    @Body() dto: RefreshDto = new RefreshDto(),
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = readCookie(request.headers.cookie, REFRESH_COOKIE) ?? dto.refreshToken;
    if (!refreshToken) throw new UnauthorizedException('Missing refresh token');
    const result = await this.authService.refresh(refreshToken);
    setAuthCookies(response, result);
    return { user: result.user };
  }

  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() dto: TokenDto) {
    await this.authService.verifyEmail(dto.token);
    return { success: true };
  }

  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password-reset token (dev response includes it)' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto.token, dto.newPassword);
    return { success: true };
  }

  @Post('logout')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentUser() user: AuthenticatedUser, @Res({ passthrough: true }) response: Response) {
    await this.authService.logout(user.id);
    clearAuthCookies(response);
    return { success: true };
  }
}
