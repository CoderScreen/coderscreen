import { indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { css } from '@codemirror/lang-css';
import { go } from '@codemirror/lang-go';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { php } from '@codemirror/lang-php';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import type { RoomSchema } from '@coderscreen/api/schema/room';
import { basicSetup, EditorView } from 'codemirror';
import { useCallback, useEffect, useRef, useState } from 'react';
import { yCollab } from 'y-codemirror.next';
import * as Y from 'yjs';
import { getWorkspaceTemplate } from '@/components/room/editor/lib/languageTemplate';
import { LspSession, type LspStatus } from '@/components/room/editor/lsp/LspSession';
import { lspExtensions } from '@/components/room/editor/lsp/lspExtensions';
import { getLspTarget } from '@/components/room/editor/lsp/lspLanguages';
import { useRoomContext } from '@/contexts/RoomContext';
import { useCurrentRoomId } from '@/lib/params';
import {
  addItemToParentById,
  checkPathExists,
  createFileEntry,
  createFolderEntry,
  FS_MAP_KEY,
  FSEntry,
  findItemByPath,
  generateId,
  getFileKey,
  getPathFromId,
  removeItemFromParentById,
  renameItemById,
} from '@/query/realtime/multi-file/docUtils';

// File type system for individual files (separate from room language)
export type FileType =
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'rust'
  | 'c++'
  | 'c'
  | 'java'
  | 'go'
  | 'php'
  | 'ruby'
  | 'bash'
  | 'react'
  | 'vue'
  | 'nextjs'
  | 'svelte'
  | 'solidjs'
  | 'css'
  | 'html'
  | 'json'
  | 'markdown'
  | 'jsx'
  | 'tsx'
  | 'unknown';

export interface FsNode {
  id: string; // Stable ID (e.g., "id_1234567890_abc123")
  name: string; // Display name (e.g., "Button.tsx")
  type: 'file' | 'folder';
  parentId: string | null; // Reference to parent folder ID

  // Computed properties
  path: string; // Computed full path

  // optional prop
  children?: FsNode[];
  fileType?: FileType;
  isExpanded?: boolean;
}

// Helper function to get file type from file path
export const getFileTypeFromPath = (path: string): FileType => {
  const ext = path.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'js':
      return 'javascript';
    case 'ts':
      return 'typescript';
    case 'jsx':
      return 'jsx';
    case 'tsx':
      return 'tsx';
    case 'vue':
      return 'vue';
    case 'py':
      return 'python';
    case 'java':
      return 'java';
    case 'cpp':
      return 'c++';
    case 'c':
      return 'c';
    case 'php':
      return 'php';
    case 'rb':
      return 'ruby';
    case 'go':
      return 'go';
    case 'rs':
      return 'rust';
    case 'sh':
      return 'bash';
    case 'css':
      return 'css';
    case 'html':
    case 'htm':
      return 'html';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'svelte':
      return 'svelte';
    default:
      return 'unknown';
  }
};

// Map a file's detected type to its CodeMirror language extension so each file
// is highlighted/edited with the correct grammar. Previously every file was
// loaded with the JS/TS extension, so Python, Go, Rust, etc. were rendered (and
// auto-indented) as TypeScript. Types without an installed grammar (e.g. ruby,
// bash) fall back to plain text rather than the wrong language.
export const getLanguageExtension = (fileType: FileType): Extension => {
  switch (fileType) {
    case 'javascript':
    case 'jsx':
      return javascript({ jsx: true });
    case 'typescript':
    case 'tsx':
      return javascript({ jsx: true, typescript: true });
    case 'python':
      return python();
    case 'java':
      return java();
    case 'c':
    case 'c++':
      return cpp();
    case 'go':
      return go();
    case 'rust':
      return rust();
    case 'php':
      return php();
    case 'css':
      return css();
    case 'html':
      return html();
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    // No dedicated grammar installed — HTML is the closest fit for the
    // template-based frameworks, everything else stays plain text.
    case 'vue':
    case 'svelte':
      return html();
    default:
      return [];
  }
};

const API_URL = import.meta.env.VITE_API_URL;

// Helper function to create a FsNode from an entry and ID
const createFsNode = (entry: FSEntry, id: string, fsMap: Y.Map<FSEntry>): FsNode => {
  const path = getPathFromId(fsMap, id);
  const fileType = entry.type === 'file' ? getFileTypeFromPath(entry.name) : undefined;

  return {
    id,
    name: entry.name,
    type: entry.type,
    parentId: entry.parentId,
    fileType,
    isExpanded: false,
    children: entry.type === 'folder' ? [] : undefined,
    path,
  };
};

// Helper function to build file tree from fs map
const buildFileTree = (fsMap: Y.Map<FSEntry>): FsNode[] => {
  const nodeMap = new Map<string, FsNode>();
  const rootNodes: FsNode[] = [];

  // First pass: Create all nodes from fs map entries
  fsMap.forEach((entry, id) => {
    const node = createFsNode(entry, id, fsMap);
    nodeMap.set(id, node);
  });

  // Second pass: Build parent-child relationships
  fsMap.forEach((entry, id) => {
    const node = nodeMap.get(id);
    if (!node) return;

    if (entry.parentId && nodeMap.has(entry.parentId)) {
      // Add to parent's children
      const parent = nodeMap.get(entry.parentId);
      if (parent?.children) {
        parent.children.push(node);
      }
    } else {
      // This is a root-level node
      rootNodes.push(node);
    }
  });

  // Sort function for folders first, then files, then alphabetically
  const sortNodes = (nodes: FsNode[]) => {
    nodes.sort((a, b) => {
      if (a.type === 'folder' && b.type === 'file') return -1;
      if (a.type === 'file' && b.type === 'folder') return 1;
      return a.name.localeCompare(b.name);
    });
  };

  // Sort root nodes
  sortNodes(rootNodes);

  // Sort children recursively
  const sortChildrenRecursively = (nodes: FsNode[]) => {
    nodes.forEach((node) => {
      if (node.children && node.children.length > 0) {
        sortNodes(node.children);
        sortChildrenRecursively(node.children);
      }
    });
  };

  sortChildrenRecursively(rootNodes);

  return rootNodes;
};

// Ended interviews are read-only. Both are needed: `readOnly` blocks edits
// (including undo), `editable` stops the editor taking focus and a caret.
const readOnlyExtension = (isReadOnly: boolean): Extension => [
  EditorState.readOnly.of(isReadOnly),
  EditorView.editable.of(!isReadOnly),
];

export function useMultiFileCodeEditor(elementRef: React.RefObject<HTMLDivElement | null>) {
  const { provider, isReadOnly } = useRoomContext();

  const [files, setFiles] = useState<FsNode[]>([]);
  const [selectedFile, _setSelectedFile] = useState<string | undefined>();

  const editorViewRef = useRef<EditorView>(null);

  // Each file gets its own editor state, so read-only lives in a compartment
  // that new states start from and the open view is reconfigured through.
  const readOnlyCompartmentRef = useRef(new Compartment());
  const isReadOnlyRef = useRef(isReadOnly);

  // One language server connection per room, shared by every file's editor
  // state. It only connects once the editor is actually used.
  const roomId = useCurrentRoomId();
  const lspSessionRef = useRef<{ server: string; session: LspSession } | null>(null);
  const [lspStatus, setLspStatus] = useState<LspStatus>('idle');
  const getLspSession = useCallback(
    (server: string) => {
      const current = lspSessionRef.current;
      if (current?.server === server) return current.session;

      // The room's language changed. The old files' editors are gone, so drop
      // their connection rather than leave it open until it idles out.
      current?.session.dispose();
      const session = new LspSession(
        `${API_URL.replace(/^http/, 'ws')}/rooms/${roomId}/public/lsp?language=${server}`
      );
      session.onStatusChange(setLspStatus);
      lspSessionRef.current = { server, session };
      return session;
    },
    [roomId]
  );

  const getOrCreateView = useCallback(
    (initialState: EditorState) => {
      const viewRef = editorViewRef.current;
      if (viewRef) {
        return viewRef;
      }

      if (!elementRef.current) {
        return;
      }

      // Additional check to ensure the element is actually in the DOM
      if (!elementRef.current.isConnected) {
        return;
      }

      try {
        const view = new EditorView({
          state: initialState,
          parent: elementRef.current,
        });

        editorViewRef.current = view;
        return view;
      } catch (error) {
        console.error('Failed to create CodeMirror view:', error);
        return;
      }
    },
    [elementRef]
  );

  // Create or get Y.Text for a specific file
  const getOrCreateEditorState = useCallback(
    (fileId: string) => {
      const ytext = provider.doc.getText(getFileKey(fileId));

      // Resolve the file's language from its path so it gets the right grammar.
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);
      const filePath = getPathFromId(fsMap, fileId);
      const fileType = getFileTypeFromPath(filePath);

      const undoManager = new Y.UndoManager(ytext);

      // Read from the doc rather than React state so this callback (and the
      // editor states it creates) doesn't change identity on language switches.
      const lspTarget = getLspTarget(provider.doc.getText('language').toString(), fileType);
      const lspSession = lspTarget ? getLspSession(lspTarget.server) : null;
      // Slow-starting servers get a head start in live rooms; the rest wait
      // for the editor to be used. Ended rooms are read-only, so skip them.
      const isLive = provider.doc.getText('status').toString() === 'active';
      if (lspTarget?.connectOnOpen && isLive) lspSession?.activate();

      const state = EditorState.create({
        doc: ytext.toString(),
        extensions: [
          basicSetup,
          yCollab(ytext, null, { undoManager }),
          keymap.of([indentWithTab]),
          getLanguageExtension(fileType),
          readOnlyCompartmentRef.current.of(readOnlyExtension(isReadOnlyRef.current)),
          lspTarget && lspSession
            ? lspExtensions(lspSession, {
                path: filePath,
                languageId: lspTarget.languageId,
              })
            : [],
        ],
      });

      return state;
    },
    [provider, getLspSession]
  );

  const switchToFile = useCallback(
    (fileId: string) => {
      const state = getOrCreateEditorState(fileId);

      const view = getOrCreateView(state);

      if (view) {
        view.setState(state);
      } else {
        console.warn('Failed to create or get view for file:', fileId);
      }
    },
    [getOrCreateEditorState, getOrCreateView]
  );

  // Create a new file
  const createFile = useCallback(
    (filePath: string, content?: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      // Generate unique ID for the file
      const fileId = generateId();

      // Parse the path to get name and parent
      const pathParts = filePath.split('/');
      const fileName = pathParts.pop() || '';
      const parentPath = pathParts.join('/');
      const parentResult = parentPath ? findItemByPath(fsMap, parentPath) : null;
      const parentId = parentResult?.entry.type === 'folder' ? parentResult.id : null;

      // Create file entry
      const fileEntry = createFileEntry(fileName, parentId);
      fsMap.set(fileId, fileEntry);

      // Add to parent folder if it exists
      if (parentId) {
        addItemToParentById(fsMap, fileId, parentId);
      }

      // Create Y.Text for file content
      const ytext = provider.doc.getText(getFileKey(fileId));
      ytext.insert(0, content ?? '');
    },
    [provider]
  );

  // Delete a file
  const deleteFile = useCallback(
    (filePath: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      const result = findItemByPath(fsMap, filePath);
      if (!result) return;

      const { id: fileId } = result;

      // Delete Y.Text content
      const ytext = provider.doc.getText(getFileKey(fileId));
      ytext.delete(0, ytext.length);

      // Remove from fs map
      fsMap.delete(fileId);

      // Remove from parent folder
      removeItemFromParentById(fsMap, fileId);
    },
    [provider]
  );

  // Rename a file
  const renameFile = useCallback(
    (oldPath: string, newPath: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      const result = findItemByPath(fsMap, oldPath);
      if (!result) return;

      const { id: fileId } = result;

      // Parse new path to get new name
      const newName = newPath.split('/').pop() || '';

      // Update the file entry
      renameItemById(fsMap, fileId, newName);
    },
    [provider]
  );

  const createFolder = useCallback(
    (folderPath: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      // Generate unique ID for the folder
      const folderId = generateId();

      // Parse the path to get name and parent
      const pathParts = folderPath.split('/');
      const folderName = pathParts.pop() || '';
      const parentPath = pathParts.join('/');
      const parentResult = parentPath ? findItemByPath(fsMap, parentPath) : null;
      const parentId = parentResult?.entry.type === 'folder' ? parentResult.id : null;

      // Create folder entry
      const folderEntry = createFolderEntry(folderName, parentId);
      fsMap.set(folderId, folderEntry);

      // Add to parent folder if it exists
      if (parentId) {
        addItemToParentById(fsMap, folderId, parentId);
      }
    },
    [provider]
  );

  const deleteFolder = useCallback(
    (folderPath: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      const result = findItemByPath(fsMap, folderPath);
      if (!result) return;

      const { id: folderId } = result;

      // Remove from fs map
      fsMap.delete(folderId);

      // Remove from parent folder
      removeItemFromParentById(fsMap, folderId);
    },
    [provider]
  );

  const renameFolder = useCallback(
    (oldPath: string, newPath: string) => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

      const result = findItemByPath(fsMap, oldPath);
      if (!result) return;

      const { id: folderId } = result;

      // Parse new path to get new name
      const newName = newPath.split('/').pop() || '';

      // Update the folder entry
      renameItemById(fsMap, folderId, newName);
    },
    [provider]
  );

  const handleWorkspaceReset = useCallback(
    (language: RoomSchema['language']) => {
      // this function should go through all files and delete them.
      // then create the new files with the new language
      provider.doc.transact(() => {
        const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

        // Clear all existing entries
        fsMap.forEach((_, id) => {
          const entry = fsMap.get(id);
          if (entry?.type === 'file') {
            const ytext = provider.doc.getText(getFileKey(id));
            ytext.delete(0, ytext.length);
          }
        });
        fsMap.clear();

        const template = getWorkspaceTemplate(language);

        template.forEach((file) => {
          if (file.isFolder) {
            createFolder(file.path);
          } else {
            createFile(file.path, file.code);
          }
        });
      });
    },
    [createFile, createFolder, provider.doc]
  );

  // Lock or unlock the open file when the interview ends (or the status loads).
  useEffect(() => {
    isReadOnlyRef.current = isReadOnly;
    editorViewRef.current?.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure(readOnlyExtension(isReadOnly)),
    });
  }, [isReadOnly]);

  // #########################################################
  // CLEANUP FUNCTIONS
  // #########################################################

  useEffect(() => {
    // subscribe to fs map changes
    // Get files from the provider and convert to FsNode tree
    const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);

    // first initialize the files
    setFiles(buildFileTree(fsMap));

    const updateFiles = () => {
      setFiles(buildFileTree(fsMap));
    };

    // then subscribe to changes
    fsMap.observe(updateFiles);

    return () => {
      editorViewRef.current?.destroy();
      lspSessionRef.current?.session.dispose();
      lspSessionRef.current = null;
    };
  }, [provider]);

  const setSelectedFile = useCallback(
    (fileId: string) => {
      _setSelectedFile(fileId);
      switchToFile(fileId);
    },
    [switchToFile]
  );

  // Helper function to find file ID by path (for backward compatibility)
  const findFileIdByPath = useCallback(
    (filePath: string): string | null => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);
      const result = findItemByPath(fsMap, filePath);
      return result?.id || null;
    },
    [provider]
  );

  const focusEditor = useCallback(() => {
    editorViewRef.current?.focus();
  }, []);

  // Check if a path exists in the file system
  const checkIfPathExists = useCallback(
    (path: string, type: 'file' | 'folder'): boolean => {
      const fsMap = provider.doc.getMap<FSEntry>(FS_MAP_KEY);
      return checkPathExists(fsMap, path, type);
    },
    [provider]
  );

  return {
    createFile,
    deleteFile,
    renameFile,
    createFolder,
    deleteFolder,
    renameFolder,
    handleWorkspaceReset,
    selectedFile,
    setSelectedFile,
    findFileIdByPath,
    files,
    focusEditor,
    editorVisible: !!editorViewRef.current,
    checkIfPathExists,
    lspStatus,
  };
}
