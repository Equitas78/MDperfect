import type { MarkdownDocument } from '../engine/types';
import { ARCHITECTURE_RFC_DOC } from './samples/architectureRfc';
import { FORMATTING_SPEC_DOC } from './samples/formattingSpec';
import { MERMAID_GALLERY_DOC } from './samples/mermaidGallery';

export { STARTER_TEMPLATE } from './samples/starterTemplate';

export const SEED_DOCUMENTS: MarkdownDocument[] = [
  ARCHITECTURE_RFC_DOC,
  MERMAID_GALLERY_DOC,
  FORMATTING_SPEC_DOC,
];
