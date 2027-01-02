import type { DiscoverySource } from './discover';

export interface LibraryMapSeed {
  bookId?: number;
  source?: DiscoverySource;
  providerId?: string;
}
export interface LibraryMapAnalysisRequest extends LibraryMapSeed {
  candidateIds?: number[];
  consent: true;
}
export interface LibraryMapVerifiedBook {
  id: number | string;
  title: string;
  authors: string[];
  genres: string[];
  tags: string[];
  series: string;
  description: string;
  links: Array<{ source: DiscoverySource; id: string; url: string }>;
}
export interface LibraryMapAiConnection {
  book: LibraryMapVerifiedBook;
  mode: 'closest' | 'unexpected';
  theme: string;
  reason: string;
  basis: 'catalog-description' | 'catalog-metadata' | 'model-knowledge';
  provenance: 'ai-interpretation';
}
export interface LibraryMapAnalysisResponse {
  focus: LibraryMapVerifiedBook;
  connections: LibraryMapAiConnection[];
  rejectedCount: number;
  model: string;
  cached: boolean;
  promptVersion: string;
}
export interface LibraryMapSavedAnalysis {
  savedAt: string;
  analysis: LibraryMapAnalysisResponse;
}
export interface LibraryMapAiStatus {
  ready: boolean;
  reason: 'ready' | 'disabled' | 'no-model' | 'catalog-disabled';
}
