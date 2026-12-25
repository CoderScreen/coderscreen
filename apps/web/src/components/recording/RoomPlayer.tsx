import type { Marker } from '@coderscreen/recording';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { capture } from '@/lib/posthog';
import {
  colorOf,
  RoomReplay,
  type RoomSeek,
  readCode,
  readColors,
  readFiles,
} from '@/lib/recording/roomReplay';
import type { LoadedRecording } from '@/lib/recording/segments';
import { cx } from '@/lib/utils';
import { MomentList } from './MomentList';
import { PlaybackControls } from './PlaybackControls';
import { type Highlight, PlaybackEditor } from './PlaybackEditor';
import { RoomPanels } from './RoomPanels';
import { usePlayer } from './usePlayer';

// How long new text stays lit and a cursor stays visible, at normal speed.
const HIGHLIGHT_MS = 1500;
const CURSOR_MS = 5000;

const panelClass = 'h-full overflow-hidden rounded-lg border border-gray-200 bg-white';

/** The room at time `t`. Null until the first moment is ready. */
function useRoomSeek(recording: LoadedRecording, t: number) {
  const replay = useMemo(() => new RoomReplay(recording), [recording]);
  const [result, setResult] = useState<Exclude<RoomSeek, { status: 'superseded' }> | null>(null);
  useEffect(() => {
    void replay.seek(t).then((next) => {
      if (next.status !== 'superseded') setResult(next);
    });
  }, [replay, t]);
  return result;
}

interface RoomPlayerProps {
  recording: LoadedRecording;
  moments: Marker[];
}

/** Plays back an interview: the code as it was written, and the rest of the room. */
export const RoomPlayer = ({ recording, moments }: RoomPlayerProps) => {
  const { times } = recording;
  const { player, state } = usePlayer(times, moments);
  const seek = useRoomSeek(recording, state.t);
  const moment = seek?.status === 'ok' ? seek.state : null;
  const [chosenFile, setChosenFile] = useState<string | null>(null);
  const lastEditedFile = useRef<string | null>(null);

  const jump = (target: Marker) => {
    player.seek(target.t);
    capture('recording_moment_jumped', { from: 'list', type: target.type });
  };

  const view = useMemo(() => {
    if (!moment) return null;
    const { doc, recentEdits } = moment;
    const files = readFiles(doc);
    const has = (id: string | null) => files.some((file) => file.id === id);
    lastEditedFile.current = recentEdits[recentEdits.length - 1]?.fileId ?? lastEditedFile.current;
    // Follows whoever is typing until the viewer picks a file.
    const file =
      files.find((f) => f.id === (has(chosenFile) ? chosenFile : lastEditedFile.current)) ??
      files[0];
    if (!file) return { files, file: null, code: '', highlights: [] };

    const colors = readColors(doc);
    const cursors = new Map<string, number>();
    recentEdits.forEach((edit, i) => {
      if (edit.fileId === file.id) cursors.set(edit.actor.id, i);
    });
    const age = (t: number) => (state.t - t) / state.speed;
    const highlights = recentEdits.flatMap((edit, i): Highlight[] => {
      const isCursor = cursors.get(edit.actor.id) === i && age(edit.t) < CURSOR_MS;
      if (edit.fileId !== file.id || (age(edit.t) >= HIGHLIGHT_MS && !isCursor)) return [];
      const from = age(edit.t) < HIGHLIGHT_MS ? edit.from : edit.to;
      return [
        {
          from,
          to: edit.to,
          color: colorOf(colors, edit.actor),
          name: edit.actor.name ?? '',
          isCursor,
        },
      ];
    });
    return { files, file, code: readCode(doc, file.id), highlights };
  }, [moment, chosenFile, state.t, state.speed]);

  return (
    <>
      <div className='min-h-0 flex-1 bg-gray-100 p-2'>
        <PanelGroup direction='horizontal'>
          <Panel defaultSize={60} minSize={30}>
            <div className={cx(panelClass, 'relative flex')}>
              {view && view.files.length > 1 && (
                <ul className='w-48 shrink-0 overflow-y-auto border-r p-2'>
                  {view.files.map((file) => (
                    <li key={file.id}>
                      <button
                        type='button'
                        title={file.path}
                        onClick={() => setChosenFile(file.id === chosenFile ? null : file.id)}
                        className={cx(
                          'w-full cursor-pointer truncate rounded-md px-2 py-1 text-left text-sm hover:bg-gray-100',
                          file.id === view.file?.id ? 'bg-gray-100 text-gray-900' : 'text-gray-600'
                        )}
                      >
                        {file.path}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className='min-w-0 flex-1'>
                {view?.file && (
                  <PlaybackEditor
                    key={`${view.file.id}:${view.file.path}`}
                    path={view.file.path}
                    code={view.code}
                    highlights={view.highlights}
                  />
                )}
              </div>
              {seek?.status === 'gap' && (
                <div className='absolute inset-0 z-10 flex items-center justify-center bg-white'>
                  <p className='text-sm text-gray-500'>This part wasn't recorded.</p>
                </div>
              )}
            </div>
          </Panel>
          <PanelResizeHandle className='w-2' />
          <Panel defaultSize={40} minSize={25}>
            <PanelGroup direction='vertical'>
              <Panel defaultSize={55} minSize={20}>
                <div className={panelClass}>
                  {moment && <RoomPanels doc={moment.doc} version={moment.version} />}
                </div>
              </Panel>
              <PanelResizeHandle className='h-2' />
              <Panel defaultSize={45} minSize={15}>
                <div className={cx(panelClass, 'overflow-y-auto')}>
                  <MomentList
                    moments={moments}
                    timeline={state.timeline}
                    t={state.t}
                    onJump={jump}
                  />
                </div>
              </Panel>
            </PanelGroup>
          </Panel>
        </PanelGroup>
      </div>
      <PlaybackControls player={player} state={state} times={times} moments={moments} />
    </>
  );
};
