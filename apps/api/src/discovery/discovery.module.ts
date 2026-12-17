import { Module } from '@nestjs/common';
import { DiscoveryController } from './discovery.controller';
import { DiscoveryService } from './discovery.service';
import { CommunityController } from './community.controller';
@Module({ controllers: [DiscoveryController, CommunityController], providers: [DiscoveryService] })
export class DiscoveryModule {}
