export interface MapBook {
  id: number | string;
  origin: "owned" | "external";
  saved: boolean;
  links: { source: string; id: string; url: string }[];
  aiConnections: {
    seed: number | string;
    mode: "closest" | "unexpected";
    theme: string;
    reason: string;
    basis: string;
  }[];
  recommendations: { seed: number | string; source: string }[];
  title: string;
  authors: string[];
  genres: string[];
  tags: string[];
  series: string;
  status: string;
  year: number | null;
}
export interface LibrarySource {
  label: string;
  analysisLabel?: string;
  latest?(signal?: AbortSignal): Promise<MapDataset | null>;
  search(query: string, signal?: AbortSignal): Promise<MapBook[]>;
  enableDiscovery?(signal?: AbortSignal): Promise<void>;
  disableDiscovery?(): void;
  analyze?(
    id: number | string,
    candidateIds: number[],
    signal?: AbortSignal,
  ): Promise<{
    books: MapBook[];
    model: string;
    cached: boolean;
    rejectedCount: number;
    sample?: boolean;
  }>;
  canSave?(book: MapBook): boolean;
  save?(book: MapBook, signal?: AbortSignal): Promise<boolean>;
  load(
    id: number | string,
    signal?: AbortSignal,
    options?: { recommendations?: boolean },
  ): Promise<MapDataset>;
}
export interface MapDataset {
  focus: MapBook;
  books: MapBook[];
  limited?: boolean;
  label?: string;
  notice?: string;
  aiModel?: string;
  savedAt?: string;
  restored?: boolean;
}
export interface LibraryMapController {
  select(
    id: number | string,
    remember?: boolean,
    options?: { analyze?: boolean },
  ): Promise<void>;
  dispose(): void;
}
export function mountLibraryMap(
  host: HTMLElement,
  options: {
    source: LibrarySource;
    initialId?: number | string;
    standalone?: boolean;
    onDetails?: (id: number) => void;
    onFocus?: (id: number | string) => void;
  },
): LibraryMapController;
