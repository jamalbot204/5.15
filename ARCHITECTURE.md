# ARCHITECTURE.md: AI Agent Global Map & Context Guide

**TARGET AUDIENCE:** AI Coding Agents (Cursor, Copilot, etc.). 
**PURPOSE:** Prevent architectural side-effects, context blindness, and performance degradation during "Search and Edit" workflows. Read this document before proposing architectural changes, adding new features, or modifying core data flows.

---

## 1. Project Overview & Core Stack
**App:** Advanced AI Chat Interface powered by the Google Gemini API (`@google/genai`). Features include multi-persona character mode, Agentic RAG (Long-Term Memory), Python execution (Pyodide), Text-to-Speech (Tone.js), and Novel Archiving.
**Core Stack:**
- **Frontend:** React (TypeScript), Tailwind CSS.
- **State Management:** Zustand (Heavily modularized).
- **Persistence:** IndexedDB (Custom wrapper in `services/db/core.ts`).
- **Audio:** Tone.js (Web Audio API) for granular TTS playback.
- **Heavy Compute:** Web Workers (Python execution, MP3 encoding, ZIP Export/Import).

---

## 2. State Management & Data Flow
The app uses a highly modularized Zustand architecture. **NEVER** combine these stores or bloat them. 

### Core Data Stores (Persisted to IndexedDB)
- `useActiveChatStore`: Holds the *full* `currentChatSession` object (including all messages). This is the source of truth for the active UI.
- `useChatListStore`: Holds *summaries* (messages array stripped) of all chats for the sidebar.
- `useDataStore`: Handles direct IndexedDB syncs (e.g., `updateMessages`, `updateSettings`).

### Volatile / UI Stores (Not Persisted)
- `useStreamingStore`: **CRITICAL.** Holds the currently streaming text. Do NOT put streaming text into `useActiveChatStore` as it will cause the entire app to re-render on every token.
- `useGlobalUiStore`: Theme, language (RTL/LTR), font sizes.
- `useSettingsUI` / `useEditorUI` / `useConfirmationUI`: Manages modal visibility. **Rule:** Keep local UI toggles (e.g., dropdown open/close) inside components via `useState`. Only use these stores for global overlays.

### Gemini API Stores (Facade Pattern)
- `useGeminiApiStore`: A facade that aggregates actions from sub-stores. **Do not add logic here.**
- `useMessageSender`: Handles new message generation, tool calling loops, and agentic steps.
- `useMessageRegenerator`: Handles regenerating specific AI messages.
- `useContentFixer`: Handles editing past messages and continuing prefixes.

---

## 3. Highly Fragile Subsystems (HANDLE WITH EXTREME CARE)

### A. The Streaming Regex Trap (`useMessageSender.ts`)
- **Danger:** The app supports hiding "Thoughts" (e.g., `<thought>...</thought>`) from the UI *during* the live stream. This is done via a complex Regex inside the `handleStreamUpdate` callback.
- **Rule:** If you modify the streaming logic, you **MUST** preserve the `blockRegex` and `openTagRegex` logic. Failing to do so will leak raw XML tags into the user's chat UI.

### B. The Auto-Send Loop (`useAutoSendStore.ts`)
- **Danger:** The auto-send feature relies on a recursive `_tick()` function that watches the `isLoading` state from `useGeminiStatusStore`.
- **Rule:** If you modify API error handling or loading states, ensure `isLoading` is strictly toggled. If `isLoading` is set to `false` prematurely, the auto-send loop will trigger concurrent API calls and crash the app.

### C. File API Polling (`services/llm/media.ts`)
- **Danger:** Uploading files to Gemini is asynchronous. A successful upload returns a `PROCESSING` state.
- **Rule:** You **MUST** use `pollFileStateUntilActive` after uploading a file. Do not attempt to send a message with a file URI until the polling confirms the state is `ACTIVE`.

### D. Audio Chunking & Deletion (`useAudioStore.ts` & `audioDb.ts`)
- **Danger:** Long TTS audio is split into chunks to bypass API limits. They are stored in IndexedDB as `${messageId}_part_${i}`.
- **Rule:** If you write logic to delete a message or clear audio cache, you **CANNOT** just delete `messageId`. You MUST loop through `message.cachedAudioSegmentCount` and delete every `_part_${i}`. Otherwise, you will cause massive IndexedDB memory leaks.

---

## 4. Feature Map & Hidden Dependencies

### A. IndexedDB Migrations (DO NOT BREAK)
- **Hidden Link:** `services/db/core.ts` manages the database schema.
- **Dependency:** If you add a new Object Store or change a `keyPath`, you **MUST** increment `DB_VERSION` and add a new `if (oldVersion < X)` block inside the `onupgradeneeded` function. Failing to do this will corrupt the app for existing users.

### B. Web Worker Lifecycle & Memory Leaks
- **Hidden Link:** Heavy tasks (Audio encoding, ZIP export, Python) use Web Workers.
- **Dependency:** You **MUST** ensure workers are terminated (`worker.terminate()`) and event listeners are removed after the task completes or fails. Look at `exportWorkerService.ts` for the correct cleanup pattern. Do not leave dangling workers.

### C. Dual-State Syncing (Active vs. List)
- **Hidden Link:** The Sidebar and the Main Chat view use different stores for performance.
- **Dependency:** If you manually update a chat's metadata (title, settings, last message) in the DB, you MUST update both `useActiveChatStore` AND `useChatListStore`. (Note: `updateCurrentChatSession` in `useActiveChatStore` handles this automatically, use it whenever possible).

### D. Message Deletion & Memory Rollback
- **Hidden Link:** Deleting a message is NOT just removing it from an array. 
- **Dependency:** You MUST use `useInteractionStore.getState().deleteSingleMessage`. This function triggers `performMemoryRollback` to revert the Agentic JSON Profile, and deletes associated Audio Buffers and Vector Embeddings from IndexedDB.

### E. Error Classification UI
- **Hidden Link:** The UI renders specific buttons (like "Refresh Attachments") based on the error type.
- **Dependency:** If you add new API calls, you must pass errors through `classifyGeminiError` (in `services/llm/utils.ts`) to assign an `errorType` to the message object. Do not just dump raw string errors into the chat state.

### F. Export & Import of External Models
- **Hidden Link:** External models are stored in IndexedDB metadata (`METADATA_KEYS.EXTERNAL_MODELS`).
- **Dependency:** When exporting/importing, ensure `includeExternalModels` is handled in `useExportStore.ts` and `importWorkerService.ts`. After import, `useExternalModelsStore.getState().init()` MUST be called to refresh the UI.

---

## 5. Performance Critical Paths (Do Not Break)

### `ChatMessageList.tsx` & `@tanstack/react-virtual`
- **Rule:** The message list is virtualized. Elements are absolutely positioned.
- **Gotcha:** Do NOT introduce CSS that breaks height calculations (e.g., unconstrained absolute children, negative margins that overflow without padding).
- **Gotcha:** Do NOT force scroll-to-bottom on every render. Use the smart stickiness logic already implemented (`isAtBottomRef`).

### `MessageContent.tsx` (Markdown)
- **Rule:** This component renders hundreds of times. 
- **Gotcha:** Do NOT add heavy Regex, unmemoized functions, or deep DOM traversals inside this component. Use `useMemo` for any text preprocessing (like `preprocessMessageContent`).

### Zustand Selectors
- **Rule:** Always use `useShallow` when selecting multiple properties from a store to prevent unnecessary re-renders.
- *Bad:* `const { a, b } = useStore();`
- *Good:* `const { a, b } = useStore(useShallow(state => ({ a: state.a, b: state.b })));`

---

## 6. STRICT CONSISTENCY RULES & AI GOTCHAS

You MUST follow these consistency rules strictly when modifying or adding code:

1. **Feature Isolation & Modularity (Separation of Concerns):** When introducing a completely NEW feature, complex component, or standalone logic, DO NOT bloat existing files. Create a NEW, dedicated file (e.g., a new component, service, or store slice) and import it where needed. Every file must maintain a single responsibility.
2. **Components & Feedback:** NEVER instruct the use of native alerts or prompts (`window.alert`, `window.confirm`, `window.prompt`). Always use the application's established global systems (`useToastStore`, `useConfirmationUI`, `useEditorUI.getState().openFilenameInputModal`).
3. **State Management:** Respect the existing state architecture. Route logic through the established data flow patterns. Do not mutate state directly; always map/filter and return a new object.
4. **Styling & Structure:** Match the exact styling patterns (Tailwind classes, Aurora theme variables), naming conventions, and component structures used in surrounding files.
5. **DRY (Don't Repeat Yourself):** If a pattern, utility function, or component already exists for a task, you MUST reuse it rather than inventing a new approach.
6. **Abort Controllers:** Always use `handleCancelGeneration` from `useGeminiStatusStore` to stop AI generation. Do not write custom abort logic in UI components.
7. **File Uploads:** File uploads go directly to Google's File API (`services/llm/media.ts`). The app stores the `fileUri`, NOT the base64 data. Do not attempt to stuff large base64 strings into the chat history array.
8. **Translations:** Hardcoded English strings in UI components are strictly forbidden. Always use `const { t } = useTranslation();` and add new keys to `translations.ts`.

---

## 7. File Structure Guide

- `/components/chat/`: Core chat UI (`ChatView`, `MessageList`, `MessageItem`, `ChatInputArea`).
- `/components/chat/message/`: Sub-components for messages (Attachments, Audio Controls, Thoughts, Python Blocks).
- `/components/modals/`: All popup dialogs (Settings, API Keys, Confirmations).
- `/components/common/`: Reusable UI (Icons, Buttons, BaseModal, Toast).
- `/services/llm/`: Gemini API logic (`chat.ts`, `agents.ts`, `media.ts`, `history.ts`).
- `/services/db/`: IndexedDB wrappers (`core.ts`, `sessionDb.ts`, `vectorDb.ts`).
- `/services/tools/`: Gemini Function Calling definitions (`memoryTool.ts`, `pythonTool.ts`).
- `/store/`: Zustand state management.
- `/store/gemini/`: Split stores for API interactions to prevent massive files.
- `/store/ui/`: Split stores for UI state (Modals, Editor, Confirmation).