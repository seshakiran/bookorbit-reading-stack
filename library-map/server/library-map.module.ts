import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BookModule } from '../book/book.module';
import { DiscoverModule } from '../discover/discover.module';
import { MetadataFetchModule } from '../metadata-fetch/metadata-fetch.module';
import { MetadataPreferencesModule } from '../metadata-preferences/metadata-preferences.module';
import { LibraryMapController } from './library-map.controller';
import { LibraryMapService } from './library-map.service';
@Module({
  imports: [AiModule, BookModule, DiscoverModule, MetadataFetchModule, MetadataPreferencesModule],
  controllers: [LibraryMapController],
  providers: [LibraryMapService],
})
export class LibraryMapModule {}
