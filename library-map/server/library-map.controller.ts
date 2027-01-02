import { Body, Controller, Get, Header, HttpCode, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Throttle } from '@nestjs/throttler';
import { Permission } from '@bookorbit/types';
import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { FastifyReply } from 'fastify';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { LibraryMapService } from './library-map.service';

export class LibraryMapAnalysisDto {
  @IsOptional() @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER) bookId?: number;
  @IsOptional() @IsIn(['audible', 'goodreads']) source?: 'audible' | 'goodreads';
  @IsOptional() @IsString() @MaxLength(12) providerId?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(Number.MAX_SAFE_INTEGER, { each: true })
  candidateIds?: number[];
  @Equals(true) consent!: true;
}
@Controller('library-map')
@RequirePermission(Permission.DiscoverExternal)
@InteractiveOnly()
export class LibraryMapController {
  constructor(private readonly libraryMap: LibraryMapService) {}
  @Get('status')
  @Header('Cache-Control', 'no-store')
  status(@CurrentUser() user: RequestUser) {
    return this.libraryMap.status(user);
  }
  @Get('latest')
  @Header('Cache-Control', 'no-store')
  latest(@CurrentUser() user: RequestUser) {
    return this.libraryMap.latest(user);
  }
  @Post('analysis')
  @HttpCode(200)
  @RouteConfig({ bodyLimit: 8192 })
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async analyze(@Body() dto: LibraryMapAnalysisDto, @CurrentUser() user: RequestUser, @Res({ passthrough: true }) reply: FastifyReply) {
    const hangup = new AbortController();
    const close = () => {
      if (!reply.raw.writableEnded) hangup.abort();
    };
    reply.raw.on('close', close);
    reply.header('Cache-Control', 'no-store');
    try {
      return await this.libraryMap.analyze(user, dto, AbortSignal.any([hangup.signal, AbortSignal.timeout(90000)]));
    } finally {
      reply.raw.off('close', close);
    }
  }
}
