/** A rule the official source states as required fails the check; a preferred one only warns. */
export type Strength = 'required' | 'preferred';

export type PresetFormat = 'jpg' | 'png' | 'pdf';

export interface Preset {
  id: string;
  name: string;
  body: string;
  category: string;
  document: 'photo' | 'signature' | 'thumbprint' | 'id-proof' | 'certificate' | 'any';
  /** The first one is what gets made from a picture. */
  formats: PresetFormat[];
  /** The source names no format. `formats` then says only what Chameleon saves. */
  formatUnstated?: boolean;
  /** An exact size has equal minimum and maximum. */
  pixels?: {
    rule: Strength;
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
  };
  /** In kilobytes, as the source counts them. */
  sizeKB?: { min?: number; max?: number };
  color: 'colour' | 'any';
  dpi?: { value: number; rule: Strength };
  /** Without the extension. */
  fileName?: string;
  /** Width over height to start the crop at, where the source gives a shape but no pixels. */
  cropRatio?: number;
  source: { title: string; url: string };
  /** YYYY-MM-DD */
  lastVerified: string;
  notes: string[];
  /** Rules that software can't judge. */
  checkYourself: string[];
}
