export interface MapBook {
  id: number;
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
  search(query: string, signal?: AbortSignal): Promise<MapBook[]>;
  load(
    id: number,
    signal?: AbortSignal,
  ): Promise<{
    focus: MapBook;
    books: MapBook[];
    limited?: boolean;
    label?: string;
  }>;
}
export interface LibraryMapController {
  select(id: number, remember?: boolean): Promise<void>;
  dispose(): void;
}
export function mountLibraryMap(
  host: HTMLElement,
  options: {
    source: LibrarySource;
    initialId?: number;
    standalone?: boolean;
    onDetails?: (id: number) => void;
    onFocus?: (id: number) => void;
  },
): LibraryMapController;
