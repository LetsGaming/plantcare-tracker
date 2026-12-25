type EntityType = "plant" | "substrate" | "component";

interface Image {
  id: number;
  url: string;
  date: string;
  date_millis: number;
}

interface AddImage {
  date?: number;
  file: File;
}

interface EditImage {
  date?: number;
  file?: File;
}

interface APIImage {
  id: number;
  url: string;
  date: number;
}

interface APIImageDTO extends APIImage {
  srcset: string | null;
  width: number | null;
  height: number | null;
  placeholder: string | null;
}

interface ImageView {
  readonly id: number;
  readonly url: string;
  readonly srcset: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly placeholder: string | null;
  readonly dateMs: number;
}
