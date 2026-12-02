import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';

// Every editor or viewer of a question description needs the same nodes, or it
// silently drops the ones it doesn't know (images, for example).
export const questionDescriptionExtensions = [StarterKit, Image.configure({ allowBase64: false })];
