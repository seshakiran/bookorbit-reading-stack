import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { join } from 'node:path';
import { AiModule } from '../ai/ai.module';
import { BookModule } from '../book/book.module';
import { DiscoverModule } from '../discover/discover.module';
import { MetadataFetchModule } from '../metadata-fetch/metadata-fetch.module';
import { MetadataPreferencesModule } from '../metadata-preferences/metadata-preferences.module';
import { LibraryMapController } from './library-map.controller';
import { LibraryMapService } from './library-map.service';
import { LibraryMapHistoryStore } from './library-map-history';
@Module({
  imports: [AiModule, BookModule, DiscoverModule, MetadataFetchModule, MetadataPreferencesModule],
  controllers: [LibraryMapController],
  providers: [
    LibraryMapService,
    {
      provide: LibraryMapHistoryStore,
      useFactory: (config: ConfigService) =>
        new LibraryMapHistoryStore(join(config.getOrThrow<string>('storage.appDataPath'), 'library-map-analysis')),
      inject: [ConfigService],
    },
  ],
})
export class LibraryMapModule {}
