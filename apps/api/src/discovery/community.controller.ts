import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentPrincipal, Public } from '../auth/auth.decorators';
import type { Principal } from '../auth/auth.types';
import { PageDto } from '../events/events.dto';
import { CommentDto, NewCommentDto } from './discovery.dto';
import { DiscoveryService } from './discovery.service';

@ApiTags('Concert community')
@Controller('events/:eventId')
export class CommunityController {
  constructor(@Inject(DiscoveryService) private readonly discovery: DiscoveryService) {}

  @Public()
  @Get('guide')
  async guide(@Param('eventId', ParseUUIDPipe) id: string) {
    const event = await this.discovery.publicGuide(id);
    if (!event) throw new NotFoundException('Không tìm thấy sự kiện.');
    return { guide: event.guide?.content ?? null };
  }

  @Public()
  @Get('comments')
  @ApiQuery({ type: PageDto })
  comments(@Param('eventId', ParseUUIDPipe) id: string, @Query() q: PageDto) {
    return this.discovery.comments(id, q);
  }

  @ApiBearerAuth()
  @Post('comments')
  @ApiBody({ type: NewCommentDto })
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  create(
    @Param('eventId', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: NewCommentDto,
  ) {
    return this.discovery.addComment(id, p.user.id, body);
  }

  @ApiBearerAuth()
  @Patch('comments/:commentId')
  @ApiBody({ type: CommentDto })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  edit(
    @Param('eventId', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: CommentDto,
  ) {
    return this.discovery.changeComment(id, p.user.id, commentId, body);
  }

  @ApiBearerAuth()
  @Delete('comments/:commentId')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  remove(
    @Param('eventId', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.discovery.changeComment(id, p.user.id, commentId);
  }
}
