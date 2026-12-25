import { CaptureUpdateAction, reconcileElements } from '@excalidraw/excalidraw';
import type { RemoteExcalidrawElement } from '@excalidraw/excalidraw/data/reconcile';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type {
  AppState,
  Collaborator,
  CollaboratorPointer,
  ExcalidrawImperativeAPI,
  SocketId,
} from '@excalidraw/excalidraw/types';
import type YPartyKitProvider from 'y-partykit/provider';
import type * as Y from 'yjs';

type Awareness = YPartyKitProvider['awareness'];

export type WhiteboardUser = { name: string; color: string };

type Presence = WhiteboardUser & {
  pointer?: CollaboratorPointer;
  button?: 'up' | 'down';
  selectedElementIds?: AppState['selectedElementIds'];
};

const PRESENCE_FIELD = 'whiteboard';

// Each element is stored whole under its id. Excalidraw elements carry their
// own version, versionNonce and fractional `index`, so `reconcileElements`
// can merge concurrent edits and keep z-order without any extra bookkeeping.
// Deleted elements stay as `isDeleted` tombstones so deletes reach peers.
export const getWhiteboardMap = (doc: Y.Doc) => doc.getMap<ExcalidrawElement>('whiteboard');

// Anyone in the room can write anything into the Y.Map, and Excalidraw renders
// an `iframe` element's HTML with scripts and popups allowed. So only plain
// drawing elements are synced, in both directions: no iframe, embeddable,
// image (too big for the doc) or magicframe.
const SYNCED_TYPES = new Set<string>([
  'rectangle',
  'diamond',
  'ellipse',
  'arrow',
  'line',
  'freedraw',
  'text',
  'frame',
]);

export const isSyncable = (el: unknown, id: string): el is ExcalidrawElement =>
  typeof el === 'object' &&
  el !== null &&
  (el as ExcalidrawElement).id === id &&
  SYNCED_TYPES.has((el as ExcalidrawElement).type);

const signature = (el: ExcalidrawElement) => `${el.version}:${el.versionNonce}`;

export class ExcalidrawBinding {
  // What the Y.Map holds for each element, so local changes that only echo a
  // remote update aren't written back.
  private synced = new Map<string, string>();
  private presence: Presence;
  // Excalidraw replaces the scene with `initialData` once it finishes
  // loading, which is after it hands out the API. Anything applied before
  // then is wiped, so the Y.Map is loaded on the first change after loading.
  private loaded = false;
  private unsubscribers: (() => void)[] = [];

  constructor(
    private readonly api: ExcalidrawImperativeAPI,
    private readonly yElements: Y.Map<ExcalidrawElement>,
    private readonly awareness: Awareness,
    user: WhiteboardUser
  ) {
    this.presence = { ...user };

    const onRemoteChange = (event: Y.YMapEvent<ExcalidrawElement>) => {
      if (event.transaction.origin === this || !this.loaded) return;
      this.applyRemote(event.keysChanged);
    };
    yElements.observe(onRemoteChange);
    this.unsubscribers.push(() => yElements.unobserve(onRemoteChange));

    this.unsubscribers.push(api.onChange((_elements, appState) => this.onLocalChange(appState)));

    const onAwarenessChange = (_changes: unknown, origin: unknown) => {
      if (origin !== 'local') this.updateCollaborators();
    };
    awareness.on('change', onAwarenessChange);
    this.unsubscribers.push(() => awareness.off('change', onAwarenessChange));

    if (!api.getAppState().isLoading) this.load();
    this.publishPresence();
    this.updateCollaborators();
  }

  onPointerUpdate = (payload: { pointer: CollaboratorPointer; button: 'up' | 'down' }) => {
    this.presence = { ...this.presence, pointer: payload.pointer, button: payload.button };
    this.publishPresence();
  };

  destroy() {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.awareness.setLocalStateField(PRESENCE_FIELD, null);
  }

  private load() {
    this.loaded = true;
    this.applyRemote(this.yElements.keys());
  }

  private applyRemote(ids: Iterable<string>) {
    const remote: RemoteExcalidrawElement[] = [];
    for (const id of ids) {
      const el = this.yElements.get(id);
      if (!isSyncable(el, id)) continue;
      this.synced.set(id, signature(el));
      // reconcileElements fixes invalid indices in place; keep that off the
      // object the Y.Map holds.
      remote.push({ ...el } as RemoteExcalidrawElement);
    }
    if (remote.length === 0) return;

    const elements = reconcileElements(
      this.api.getSceneElementsIncludingDeleted(),
      remote,
      this.api.getAppState()
    );
    this.api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
  }

  private onLocalChange(appState: AppState) {
    if (!this.loaded) {
      this.load();
      return;
    }

    const changed = this.api
      .getSceneElementsIncludingDeleted()
      .filter((el) => isSyncable(el, el.id) && this.synced.get(el.id) !== signature(el));

    if (changed.length > 0) {
      this.yElements.doc?.transact(() => {
        for (const el of changed) {
          this.synced.set(el.id, signature(el));
          // Excalidraw mutates elements in place, so store a copy.
          this.yElements.set(el.id, { ...el });
        }
      }, this);
    }

    if (!sameSelection(this.presence.selectedElementIds, appState.selectedElementIds)) {
      this.presence = { ...this.presence, selectedElementIds: appState.selectedElementIds };
      this.publishPresence();
    }
  }

  private publishPresence() {
    this.awareness.setLocalStateField(PRESENCE_FIELD, this.presence);
  }

  private updateCollaborators() {
    const collaborators = new Map<SocketId, Collaborator>();
    this.awareness.getStates().forEach((state, clientId) => {
      const presence = state[PRESENCE_FIELD] as Presence | null | undefined;
      if (clientId === this.awareness.clientID || !presence) return;
      collaborators.set(String(clientId) as SocketId, {
        username: presence.name,
        color: { background: presence.color, stroke: presence.color },
        pointer: presence.pointer,
        button: presence.button,
        selectedElementIds: presence.selectedElementIds,
      });
    });
    this.api.updateScene({ collaborators });
  }
}

const sameSelection = (
  a: AppState['selectedElementIds'] | undefined,
  b: AppState['selectedElementIds']
) => {
  if (!a) return false;
  const aKeys = Object.keys(a);
  return aKeys.length === Object.keys(b).length && aKeys.every((id) => b[id]);
};
