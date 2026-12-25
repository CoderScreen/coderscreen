import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { tiptapContentClass } from '@/components/room/tiptap/editorStyles';
import { cx } from '@/lib/utils';

// Every editor or viewer of a question description needs the same nodes, or it
// silently drops the ones it doesn't know (images, for example).
export const questionDescriptionExtensions = [StarterKit, Image.configure({ allowBase64: false })];

/** Authors, template previews and candidates all see a description in the same type. */
export const questionDescriptionClass = (extra?: string) =>
  tiptapContentClass(cx('question-description', extra));
