
import React, { memo, useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { useActiveChatStore } from '../../store/useActiveChatStore.ts';
import { useDataStore } from '../../store/useDataStore.ts';
import { useSettingsUI } from '../../store/ui/useSettingsUI.ts';
import { useSelectionStore } from '../../store/useSelectionStore.ts';
import { useInteractionStore } from '../../store/useInteractionStore.ts';
import { useGeminiApiStore } from '../../store/useGeminiApiStore.ts';
import { clearCacheAndReload } from '../../services/pwaService.ts';
import { getModelDisplayName } from '../../services/llm/config.ts';
import { MODEL_DEFINITIONS } from '../../constants.ts';
import { applyModelSwitchWithMemory } from '../../services/utils.ts';
import { 
    Bars3Icon, UsersIcon, ArrowPathIcon, ClipboardDocumentCheckIcon, 
    XCircleIcon, StarIcon, ArrowsUpDownIcon, CheckIcon, PlusIcon, SparklesIcon,
    ChevronDownIcon, ServerIcon
} from '../common/Icons.tsx';
import ManualSaveButton from '../common/ManualSaveButton.tsx';
import FavoritesDropdown from '../common/FavoritesDropdown.tsx';
import { useGlobalUiStore } from '../../store/useGlobalUiStore.ts';
import { useTranslation } from '../../hooks/useTranslation.ts';
import { useExternalModelsStore } from '../../store/useExternalModelsStore.ts';
import { generateChatFingerprint } from '../../services/utils.ts';

interface ChatHeaderProps {
    isReorderingActive: boolean;
    toggleReordering: () => void;
    onJumpToMessage: (messageId: string) => void;
}

const ChatHeader: React.FC<ChatHeaderProps> = memo(({ isReorderingActive, toggleReordering, onJumpToMessage }) => {
    const { id, title, model, isCharacterModeActive } = useActiveChatStore(useShallow(state => ({
        id: state.currentChatSession?.id,
        title: state.currentChatSession?.title,
        model: state.currentChatSession?.model,
        isCharacterModeActive: state.currentChatSession?.isCharacterModeActive
    })));
    const { toggleSidebar, isSidebarOpen } = useGlobalUiStore();
    const { handleManualSave, updateModel, updateSettings } = useDataStore();
    const { isLoading } = useGeminiApiStore();
    const { isSelectionModeActive, toggleSelectionMode } = useSelectionStore();
    const { toggleFavoriteMessage } = useInteractionStore();
    const { openCharacterManagementModal, openCacheManagerModal } = useSettingsUI();
    const { t } = useTranslation();
    const { isExternalModeActive, activeModelId, models } = useExternalModelsStore();
    
    const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
    const favoritesButtonRef = useRef<HTMLButtonElement>(null);

    const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
    const modelButtonRef = useRef<HTMLButtonElement>(null);
    const modelMenuRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

    const isCharacterMode = isCharacterModeActive || false;
    
    let modelName = model ? getModelDisplayName(model) : '';
    if (isExternalModeActive && activeModelId) {
        const activeModel = models.find(m => m.id === activeModelId);
        if (activeModel) {
            modelName = activeModel.displayName;
        }
    }

    const currentChatSession = useActiveChatStore(state => state.currentChatSession);
    const manualCacheInfo = currentChatSession?.manualCacheInfo;
    const isCacheExpired = manualCacheInfo ? manualCacheInfo.expireTime < Date.now() : false;
    const currentFingerprint = manualCacheInfo && currentChatSession ? generateChatFingerprint(currentChatSession, manualCacheInfo.cachedMessageCount) : '';
    const isCacheInvalid = manualCacheInfo ? manualCacheInfo.fingerprint !== currentFingerprint : false;

    // Calculate position when menu opens
    useLayoutEffect(() => {
        if (isModelMenuOpen && modelButtonRef.current) {
            const rect = modelButtonRef.current.getBoundingClientRect();
            setMenuPosition({
                top: rect.bottom + 6, // Slight gap
                left: rect.left
            });
        }
    }, [isModelMenuOpen]);

    // Handle closing model menu when clicking outside or resizing
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                modelMenuRef.current && 
                !modelMenuRef.current.contains(event.target as Node) &&
                modelButtonRef.current && 
                !modelButtonRef.current.contains(event.target as Node)
            ) {
                setIsModelMenuOpen(false);
            }
        };

        const handleResize = () => {
            if (isModelMenuOpen) setIsModelMenuOpen(false);
        };

        if (isModelMenuOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            window.addEventListener('resize', handleResize);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('resize', handleResize);
        };
    }, [isModelMenuOpen]);

    const handleModelSelect = async (modelId: string) => {
        const currentChatSession = useActiveChatStore.getState().currentChatSession;
        if (!currentChatSession) return;
        setIsModelMenuOpen(false);
        
        const newSettings = applyModelSwitchWithMemory(currentChatSession.model, modelId, currentChatSession.settings);

        // Optimistic UI Update
        await useActiveChatStore.getState().updateCurrentChatSession(s => s ? ({ ...s, model: modelId, settings: newSettings }) : null);
        
        // Persist to Database
        await updateModel(currentChatSession.id, modelId);
        await updateSettings(currentChatSession.id, newSettings);
    };

    return (
        <header className="sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-[rgba(13,15,24,0.95)] border-b border-white/5 shadow-sm transition duration-300">
            <div className="flex items-center gap-3 overflow-hidden">
                <button 
                    onClick={toggleSidebar} 
                    className="p-2 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-white/20" 
                    title={isSidebarOpen ? "Hide Sidebar" : "Show Sidebar"} 
                    aria-label={isSidebarOpen ? "Hide Sidebar" : "Show Sidebar"}
                >
                    <Bars3Icon className="w-5 h-5" />
                </button>
                
                <div className="flex flex-col min-w-0">
                    <h1 className="text-sm sm:text-base font-bold text-white truncate flex items-center gap-2 tracking-tight">
                        {title ? title : t.chatInterface}
                        {isCharacterMode && <UsersIcon className="w-4 h-4 text-fuchsia-400 flex-shrink-0" />}
                    </h1>
                    {id && (
                        <>
                            <div className="flex items-center gap-2 mt-0.5">
                                <button 
                                    ref={modelButtonRef}
                                    onClick={() => {
                                        if (!isExternalModeActive) {
                                            setIsModelMenuOpen(!isModelMenuOpen);
                                        }
                                    }}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border uppercase tracking-wider shadow-[0_0_10px_-3px_rgba(0,0,0,0.3)] transition ${
                                        isExternalModeActive
                                            ? 'bg-gradient-to-r from-cyan-500/10 to-cyan-500/5 border-cyan-500/20 text-cyan-300 cursor-default'
                                            : isCharacterMode 
                                                ? 'bg-gradient-to-r from-fuchsia-500/10 to-purple-500/10 border-fuchsia-500/20 text-fuchsia-300 hover:bg-white/5 cursor-pointer' 
                                                : 'bg-gradient-to-r from-cyan-500/10 to-[var(--aurora-accent-10)] border-[var(--aurora-accent-20)] text-cyan-300 hover:bg-white/5 cursor-pointer'
                                    }`}
                                    title={isExternalModeActive ? t.externalModelActive : t.switchModel}
                                >
                                    {isExternalModeActive ? (
                                        <ServerIcon className="w-2.5 h-2.5 mr-1.5" />
                                    ) : (
                                        <SparklesIcon className="w-2.5 h-2.5 mr-1.5" />
                                    )}
                                    {modelName}
                                    {!isExternalModeActive && (
                                        <ChevronDownIcon className={`w-2.5 h-2.5 ml-1 opacity-70 transition-transform ${isModelMenuOpen ? 'rotate-180' : ''}`} />
                                    )}
                                </button>
                                
                                <button
                                    onClick={openCacheManagerModal}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border uppercase tracking-wider shadow-[0_0_10px_-3px_rgba(0,0,0,0.3)] transition cursor-pointer ${
                                        !manualCacheInfo ? 'bg-gray-500/10 border-gray-500/20 text-gray-400 hover:bg-gray-500/20' :
                                        isCacheInvalid ? 'bg-red-500/10 border-red-500/20 text-red-400 hover:bg-red-500/20' :
                                        isCacheExpired ? 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400 hover:bg-yellow-500/20' :
                                        'bg-emerald-500/10 border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20'
                                    }`}
                                    title="Manage Context Cache"
                                >
                                    <ServerIcon className="w-2.5 h-2.5 mr-1" />
                                    {!manualCacheInfo ? 'Cache' : isCacheInvalid ? 'Cache Invalid' : isCacheExpired ? 'Cache Expired' : 'Cache Active'}
                                </button>
                            </div>

                            {isModelMenuOpen && createPortal(
                                <div 
                                    ref={modelMenuRef}
                                    className="fixed w-56 aurora-panel rounded-lg shadow-xl p-1 flex flex-col gap-0.5 border border-white/10 bg-[rgba(20,20,20,0.98)] z-[100] animate-fade-in"
                                    style={{ 
                                        top: menuPosition.top, 
                                        left: menuPosition.left,
                                        // Ensure it doesn't go off-screen roughly
                                        maxWidth: 'calc(100vw - 20px)'
                                    }}
                                >
                                    <div className="px-2 py-1.5 text-[10px] font-bold text-gray-500 uppercase tracking-widest border-b border-white/5 mb-1">
                                        Select Model
                                    </div>
                                    <div className="max-h-60 overflow-y-auto custom-scrollbar flex flex-col gap-0.5">
                                        {MODEL_DEFINITIONS.map(def => (
                                            <button
                                                key={def.id}
                                                onClick={() => handleModelSelect(def.id)}
                                                className={`text-left px-3 py-2 text-xs rounded-md transition-colors flex justify-between items-center ${
                                                    model === def.id 
                                                        ? 'bg-[var(--aurora-accent-primary)] text-white font-medium shadow-md' 
                                                        : 'text-gray-300 hover:text-white hover:bg-white/10'
                                                }`}
                                            >
                                                <span className="truncate mr-2">{def.name}</span>
                                                {model === def.id && <CheckIcon className="w-3 h-3 flex-shrink-0" />}
                                            </button>
                                        ))}
                                    </div>
                                </div>,
                                document.body
                            )}
                        </>
                    )}
                </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2">
                {id && (
                    <>
                        <div className="flex items-center gap-1">
                            <ManualSaveButton 
                                onManualSave={handleManualSave} 
                                disabled={!id || isLoading} 
                                className="p-2 text-gray-400 hover:text-green-300 hover:bg-green-500/10 rounded-lg transition"
                            />
                            <button
                                onClick={clearCacheAndReload}
                                className="p-2 text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10 rounded-lg transition"
                                title={t.hardReload}
                                aria-label={t.hardReload}
                            >
                                <ArrowPathIcon className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="w-px h-4 bg-white/10 mx-1"></div>

                        <div className="flex items-center gap-1">
                            <button 
                                onClick={toggleSelectionMode} 
                                className={`p-2 rounded-lg transition ${
                                    isSelectionModeActive 
                                        ? 'bg-[var(--aurora-accent-20)] text-[var(--aurora-accent-light)] shadow-[0_0_10px_var(--aurora-accent-30)]' 
                                        : 'text-gray-400 hover:text-white hover:bg-white/5'
                                }`} 
                                title={isSelectionModeActive ? t.done : t.selectMultiple} 
                                aria-label={isSelectionModeActive ? t.done : t.selectMultiple}
                            >
                                {isSelectionModeActive ? <CheckIcon className="w-4 h-4" /> : <ClipboardDocumentCheckIcon className="w-4 h-4" />}
                            </button>
                            
                            <div className="relative">
                                <button
                                    ref={favoritesButtonRef}
                                    onClick={() => setIsFavoritesOpen(prev => !prev)}
                                    className={`p-2 rounded-lg transition ${
                                        isFavoritesOpen 
                                            ? 'bg-yellow-500/20 text-yellow-300 shadow-[0_0_10px_rgba(234,179,8,0.3)]' 
                                            : 'text-gray-400 hover:text-yellow-300 hover:bg-yellow-500/10'
                                    }`}
                                    title={t.viewFavorites}
                                    aria-label={t.viewFavorites}
                                >
                                    <StarIcon className="w-4 h-4" />
                                </button>
                                <FavoritesDropdown
                                    triggerRef={favoritesButtonRef}
                                    isOpen={isFavoritesOpen}
                                    onClose={() => setIsFavoritesOpen(false)}
                                    onJumpToMessage={(messageId) => {
                                        onJumpToMessage(messageId);
                                        setIsFavoritesOpen(false);
                                    }}
                                    onRemoveFavorite={toggleFavoriteMessage}
                                />
                            </div>
                        </div>

                        {isCharacterMode && (
                            <>
                                <div className="w-px h-4 bg-white/10 mx-1"></div>
                                <div className="flex items-center gap-1">
                                    <button 
                                        onClick={toggleReordering} 
                                        className={`p-2 rounded-lg transition ${
                                            isReorderingActive 
                                                ? 'bg-green-500/20 text-green-300 shadow-[0_0_10px_rgba(34,197,94,0.3)]' 
                                                : 'text-gray-400 hover:text-white hover:bg-white/5'
                                        }`} 
                                        title={isReorderingActive ? t.done : t.editOrder}
                                    >
                                        <ArrowsUpDownIcon className="w-4 h-4" />
                                    </button>
                                    <button 
                                        onClick={openCharacterManagementModal} 
                                        className="p-2 text-fuchsia-400 hover:text-fuchsia-300 hover:bg-fuchsia-500/10 rounded-lg transition" 
                                        title={t.manageCharacters}
                                        disabled={isReorderingActive}
                                    >
                                        <PlusIcon className="w-4 h-4" />
                                    </button>
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>
        </header>
    );
});

export default ChatHeader;
