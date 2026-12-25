export interface PlantInfoRequest {
  plantName: string;
  htmlFormatting: boolean;
  language: string;
}

export interface PlantInfoEvent {
  type: 'ai_chunk' | 'link';
  value: string;
}

export interface PlantGuideStreamer {
  streamPlantCare(
    plantName: string,
    htmlFormatting: boolean,
    onChunk: (chunk: string) => Promise<void>,
    language?: string,
  ): Promise<void>;
}

export type PlantLinkSearcher = (plantName: string) => Promise<string | null>;
