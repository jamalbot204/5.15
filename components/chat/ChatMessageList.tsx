
import React, { useRef, useCallback, useImperativeHandle, forwardRef, memo, useState, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useActiveChatStore } from '../../store/useActiveChatStore.ts';
import { useMessageStore } from '../../store/useMessageStore.ts';
import { useGeminiApiStore } from '../../store/useGeminiApiStore.ts';
import { ChatMessageRole } from '../../types.ts';
import MessageItem from './message/MessageItem.tsx';
import { useTranslation } from '../../hooks/useTranslation.ts';
import { ChevronDoubleDownIcon, ChevronDoubleUpIcon } from '../common/Icons.tsx';

import { useStreamingStore } from '../../store/useStreamingStore.ts';
import { useShallow } from 'zustand/react/shallow';

export interface ChatMessageListHandles {
    scrollToMessage: (messageId: string) => void;
}

interface ChatMessageListProps {
    onEnterReadMode: (messageId: string) => void;
}

const ChatMessageList = memo(forwardRef<ChatMessageListHandles, ChatMessageListProps>(({ onEnterReadMode }, ref) => {
    const { currentChatSession } = useActiveChatStore();
    const { visibleMessages, totalMessagesInSession, scrollBottomTrigger } = useMessageStore();
    const { isLoading } = useGeminiApiStore();
    const { isStreaming } = useStreamingStore(useShallow(state => ({
        isStreaming: state.isStreaming
    })));
    const { t } = useTranslation();

    const messageListRef = useRef<HTMLDivElement>(null);
    const virtualizerContainerRef = useRef<HTMLDivElement>(null);
    const [expansionState, setExpansionState] = useState<Record<string, { content?: boolean; thoughts?: boolean }>>({});
    
    // Scroll Buttons State
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [showScrollBottom, setShowScrollBottom] = useState(false);

    // Smart Scroll Logic Refs
    const isPinnedRef = useRef(true);
    const lastMessageIdRef = useRef<string | null>(null);

    const ticking = useRef(false);

    const isCharacterMode = currentChatSession?.isCharacterModeActive || false;
    const characters = currentChatSession?.aiCharacters || [];
    const activeMemoryAnchorId = currentChatSession?.settings.activeMemoryAnchorId;

    const virtualizer = useVirtualizer({
        count: visibleMessages.length,
        getScrollElement: () => messageListRef.current,
        estimateSize: () => 150,
        overscan: 5,
        measureElement: (element) => (element as HTMLElement).offsetHeight,
    });

    // Prevent virtualizer from auto-scrolling when the last message grows (e.g. during streaming)
    // This fixes the issue where scrolling up during streaming pulls the user down line by line.
    virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, delta, instance) => {
        if (item.index === visibleMessages.length - 1) {
            return false;
        }
        return item.start < (instance as any).getScrollOffset() + ((instance as any).scrollAdjustments || 0);
    };

    const toggleExpansion = useCallback((messageId: string, type: 'content' | 'thoughts') => {
        setExpansionState(prev => ({ ...prev, [messageId]: { ...prev[messageId], [type]: !prev[messageId]?.[type] } }));
    }, []);

    // 1. SCROLL HANDLER: Track if user is at the bottom
    const handleScroll = useCallback(() => {
        if (!messageListRef.current || ticking.current) return;
        ticking.current = true;
        requestAnimationFrame(() => {
            if (messageListRef.current) {
                const { scrollTop, scrollHeight, clientHeight } = messageListRef.current;
                const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
                
                // If user scrolls up (distance from bottom increases), break pin
                if (distanceFromBottom > 15) {
                    isPinnedRef.current = false;
                } else {
                    // If user hits the bottom, re-pin
                    isPinnedRef.current = true;
                }

                setShowScrollTop(scrollTop > 500);
                setShowScrollBottom(distanceFromBottom > 500);
            }
            ticking.current = false;
        });
    }, []);

    // 1b. PHYSICAL INTERACTION HANDLERS: Break pin synchronously to beat RAF race condition
    const breakPin = useCallback(() => {
        isPinnedRef.current = false;
    }, []);

    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        const el = messageListRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        // Break pin if clicking on scrollbar (right or left edge)
        if (e.clientX > rect.right - 20 || e.clientX < rect.left + 20) {
            isPinnedRef.current = false;
        }
    }, []);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
            isPinnedRef.current = false;
        }
    }, []);

    const scrollToTop = useCallback(() => {
        virtualizer.scrollToIndex(0, { align: 'start', behavior: 'auto' });
    }, [virtualizer]);

    const scrollToBottom = useCallback(() => {
        if (visibleMessages.length > 0) {
            virtualizer.scrollToIndex(visibleMessages.length - 1, { align: 'end', behavior: 'auto' });
        }
    }, [virtualizer, visibleMessages.length]);

    // 2. CHAT SWITCH: Always force scroll to bottom when opening a new chat
    useEffect(() => {
        if (currentChatSession?.id && visibleMessages.length > 0) {
            isPinnedRef.current = true;
            setTimeout(() => {
                virtualizer.scrollToIndex(visibleMessages.length - 1, { align: 'end' });
            }, 0);
        }
    }, [currentChatSession?.id]);



    // 3. SMART STICKINESS: Auto-scroll on new messages at the bottom
    useEffect(() => {
        if (visibleMessages.length > 0) {
            const currentLastMessage = visibleMessages[visibleMessages.length - 1];
            
            // If a NEW message was added at the BOTTOM
            if (lastMessageIdRef.current !== currentLastMessage.id) {
                lastMessageIdRef.current = currentLastMessage.id;
                
                // Always re-pin and scroll to bottom for new messages
                isPinnedRef.current = true;
                requestAnimationFrame(() => {
                    virtualizer.scrollToIndex(visibleMessages.length - 1, { align: 'end' });
                });
            } else if (!isStreaming && isPinnedRef.current) {
                // If we are just updating an existing message and we are pinned
                requestAnimationFrame(() => {
                    virtualizer.scrollToIndex(visibleMessages.length - 1, { align: 'end' });
                });
            }
        } else {
            lastMessageIdRef.current = null;
        }
    }, [visibleMessages, isStreaming, virtualizer]);

    // 3b. RESIZE OBSERVER: Smoothly follow the content as it grows, without layout thrashing
    useEffect(() => {
        const el = messageListRef.current;
        const innerContainer = virtualizerContainerRef.current;
        if (!el || !innerContainer) return;

        const observer = new ResizeObserver(() => {
            if (isPinnedRef.current && isStreaming && visibleMessages.length > 0) {
                // Direct DOM manipulation is safer here to avoid React state loops with the virtualizer
                el.scrollTop = el.scrollHeight;
            }
        });

        observer.observe(innerContainer);

        return () => observer.disconnect();
    }, [isStreaming, visibleMessages.length, virtualizer]);

    // 4. EXPLICIT TRIGGER: Auto-scroll on delete/bulk actions
    useEffect(() => {
        if (visibleMessages.length > 0) {
            setTimeout(() => {
                virtualizer.scrollToIndex(visibleMessages.length - 1, { align: 'end' });
            }, 0);
        }
    }, [scrollBottomTrigger]);

    useImperativeHandle(ref, () => ({
        scrollToMessage: (messageId: string) => {
            const index = visibleMessages.findIndex(m => m.id === messageId);
    
            const highlightElement = (targetId: string) => {
                // Delay to allow virtualizer to render the element in the DOM
                setTimeout(() => {
                    const element = messageListRef.current?.querySelector(`#message-item-${targetId}`);
                    if (element) {
                        // Cleanup previous animation classes if present to reset
                        element.classList.remove(
                            'transition-colors', 'duration-300', 'duration-[1500ms]', 'ease-out', 
                            'bg-cyan-500/20'
                        );
                        
                        // Force reflow
                        void (element as HTMLElement).offsetWidth;

                        // Phase 1: Focus Flash (Fast entry)
                        element.classList.add(
                            'transition-colors', 
                            'duration-300', 
                            'ease-out',
                            'bg-cyan-500/20'
                        );

                        // Phase 2: Slow Fade Out (Relaxation)
                        setTimeout(() => {
                            // Switch to slow duration for the return animation
                            element.classList.remove('duration-300');
                            element.classList.add('duration-[1500ms]');
                            
                            // Remove highlight property to trigger the transition back to normal
                            element.classList.remove('bg-cyan-500/20');
                            
                            // Final cleanup after fade completes
                            setTimeout(() => {
                                element.classList.remove('transition-colors', 'duration-[1500ms]', 'ease-out');
                            }, 1500);
                        }, 400); // Hold the flash for 400ms before fading out
                    }
                }, 150); // Short delay for virtualizer rendering
            };
    
            if (index > -1) {
                virtualizer.scrollToIndex(index, { align: 'center', behavior: 'auto' });
                highlightElement(messageId);
            }
        }
    }), [visibleMessages, virtualizer]);

    return (
        <div 
            ref={messageListRef} 
            onScroll={handleScroll} 
            onWheel={breakPin}
            onTouchMove={breakPin}
            onMouseDown={handleMouseDown}
            onKeyDown={handleKeyDown}
            className={`flex-1 p-4 sm:p-6 overflow-y-auto relative`} 
            style={{ overflowAnchor: 'none' }}
            role="log" 
            aria-live="polite"
        >
            
            {/* Top Scroll Button - Stick to absolute top edge */}
            <div className={`sticky top-0 w-full flex justify-end px-1 z-50 pointer-events-none transition-opacity duration-300 -mb-10 ${showScrollTop ? 'opacity-100' : 'opacity-0'}`}>
                <button
                    onClick={scrollToTop}
                    className="p-1.5 rounded-full bg-black/80 text-gray-400 hover:text-white hover:bg-black border border-white/10 shadow-lg pointer-events-auto transform translate-y-1"
                    title="Scroll to Top"
                >
                    <ChevronDoubleUpIcon className="w-4 h-4" />
                </button>
            </div>

            {currentChatSession ? (
                visibleMessages.length > 0 ? (
                    <div ref={virtualizerContainerRef} style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
                        {virtualizer.getVirtualItems().map((virtualItem) => {
                            const msg = visibleMessages[virtualItem.index];
                            if (!msg) return null;
                            const fullMessageList = currentChatSession!.messages;
                            const currentMessageIndexInFullList = fullMessageList.findIndex(m => m.id === msg.id);
                            const nextMessageInFullList = (currentMessageIndexInFullList !== -1 && currentMessageIndexInFullList < fullMessageList.length - 1) ? fullMessageList[currentMessageIndexInFullList + 1] : null;
                            const canRegenerateFollowingAI = msg.role === ChatMessageRole.USER && nextMessageInFullList !== null && (nextMessageInFullList.role === ChatMessageRole.MODEL || nextMessageInFullList.role === ChatMessageRole.ERROR) && !isCharacterMode;
                            
                            const isLatestMemoryUpdate = msg.id === activeMemoryAnchorId;

                            return (
                                <div className="virtual-item-container" key={virtualItem.key} ref={virtualizer.measureElement} data-index={virtualItem.index} style={{ position: 'absolute', top: `${virtualItem.start}px`, left: 0, width: '100%' }}>
                                    <MessageItem 
                                        message={msg} 
                                        canRegenerateFollowingAI={canRegenerateFollowingAI} 
                                        chatScrollContainerRef={messageListRef} 
                                        onEnterReadMode={onEnterReadMode} 
                                        isContentExpanded={!!expansionState[msg.id]?.content} 
                                        isThoughtsExpanded={!!expansionState[msg.id]?.thoughts} 
                                        onToggleExpansion={toggleExpansion} 
                                        isLatestMemoryUpdate={isLatestMemoryUpdate}
                                    />
                                </div>
                            );
                        })}
                    </div>
                ) : ( <div className="text-center text-[var(--aurora-text-secondary)] italic mt-10">{isCharacterMode && characters.length === 0 ? "Add some characters and start the scene!" : (isCharacterMode ? "Select a character to speak." : t.noChats)}</div>)
            ) : ( <div className="text-center text-[var(--aurora-text-secondary)] italic mt-10">{t.noChats}</div>)}

            {/* Bottom Scroll Button - Stick to absolute bottom edge */}
            <div className={`sticky bottom-0 w-full flex justify-end px-1 z-50 pointer-events-none transition-opacity duration-300 -mt-10 ${showScrollBottom ? 'opacity-100' : 'opacity-0'}`}>
                <button
                    onClick={scrollToBottom}
                    className="p-1.5 rounded-full bg-[var(--aurora-accent-primary)]/90 text-white hover:bg-[var(--aurora-accent-primary)] border border-white/10 shadow-lg pointer-events-auto transform -translate-y-1"
                    title="Scroll to Bottom"
                >
                    <ChevronDoubleDownIcon className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}));

export default ChatMessageList;
