import { Body, Controller, Get, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import type { AuthenticatedUser } from '../common/types.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('bookings/:bookingId/intent')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PATIENT')
  @ApiOperation({ summary: 'Create (or return the existing) payment intent for my booking' })
  createIntent(@CurrentUser() user: AuthenticatedUser, @Param('bookingId') bookingId: string) {
    return this.paymentsService.createIntent(user.id, bookingId);
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get a payment (patient owner, doctor, or admin)' })
  getOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.paymentsService.getForUser(user.id, user.role, id);
  }

  @Post(':id/simulate-success')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PATIENT')
  @ApiOperation({ summary: 'Dev-only: simulate a successful mock payment (disabled in production)' })
  simulateSuccess(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.paymentsService.simulateSuccess(user.id, id);
  }

  @Post('webhook')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Provider webhook — HMAC-SHA256 over the raw body in x-webhook-signature' })
  webhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-webhook-signature') signature?: string,
    @Body() body?: unknown,
  ) {
    const rawBody = request.rawBody ? request.rawBody.toString('utf8') : JSON.stringify(body ?? {});
    return this.paymentsService.handleWebhook(rawBody, signature);
  }
}
