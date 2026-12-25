import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, WidgetType } from '@codemirror/view';
import { diffText } from '@coderscreen/recording/editor-texts';
import { basicSetup, EditorView } from 'codemirror';
import { useEffect, useRef } from 'react';
import { getFileTypeFromPath, getLanguageExtension } from '@/query/realtime/editor.query';

/** Text to point out, and who wrote it. */
export interface Highlight {
  from: number;
  to: number;
  color: string;
  name: string;
  /** Show their name at the end of it, like a live cursor. */
  isCursor: boolean;
}

class CursorWidget extends WidgetType {
  constructor(
    private readonly color: string,
    private readonly name: string
  ) {
    super();
  }

  eq(other: CursorWidget) {
    return other.color === this.color && other.name === this.name;
  }

  toDOM() {
    const caret = document.createElement('span');
    caret.className = 'relative inline-block h-[1.2em] w-0 border-l-2 align-text-bottom';
    caret.style.borderColor = this.color;
    if (this.name) {
      const label = document.createElement('span');
      label.className =
        'pointer-events-none absolute top-full left-0 z-10 whitespace-nowrap rounded-b rounded-r px-1 font-sans text-xs text-white';
      label.style.backgroundColor = this.color;
      label.textContent = this.name;
      caret.appendChild(label);
    }
    return caret;
  }
}

const setHighlights = StateEffect.define<Highlight[]>();

const highlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setHighlights)) continue;
      const end = transaction.newDoc.length;
      return Decoration.set(
        effect.value.flatMap(({ from, to, color, name, isCursor }) => {
          if (to > end) return [];
          const marks = [];
          if (from < to) {
            const style = `background-color: ${color}33`;
            marks.push(Decoration.mark({ attributes: { style } }).range(from, to));
          }
          if (isCursor) {
            const widget = new CursorWidget(color, name);
            marks.push(Decoration.widget({ widget, side: 1 }).range(to));
          }
          return marks;
        }),
        true
      );
    }
    return decorations.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

interface PlaybackEditorProps {
  /** Remount (with `key`) for another file: the grammar comes from its path. */
  path: string;
  code: string;
  highlights: Highlight[];
}

/** A read-only editor whose text changes under the viewer, the way it was written. */
export const PlaybackEditor = ({ path, code, highlights }: PlaybackEditorProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: created once; the effect below keeps it up to date
  useEffect(() => {
    if (!containerRef.current) return;
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: code,
        extensions: [
          basicSetup,
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          getLanguageExtension(getFileTypeFromPath(path)),
          highlightField,
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    // Only what changed, so the scroll position and folded lines survive.
    const changes = diffText(view.state.doc.toString(), code) ?? undefined;
    const cursor = highlights.findLast((highlight) => highlight.isCursor);
    const follow = changes && cursor && cursor.to <= code.length;
    view.dispatch({
      changes,
      effects: [
        setHighlights.of(highlights),
        ...(follow ? [EditorView.scrollIntoView(cursor.to, { y: 'nearest', yMargin: 60 })] : []),
      ],
    });
  }, [code, highlights]);

  return (
    <div
      ref={containerRef}
      className='h-full [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto [&_.cm-activeLine]:bg-transparent! [&_.cm-activeLineGutter]:bg-transparent!'
    />
  );
};
