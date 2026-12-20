import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  History,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { SUGGESTED_CHAT_QUESTIONS } from '../data/motorcycles';
import { ApiError, generateSessionId, sendChatMessage } from '../lib/api';
import { loadChatSessions, saveChatSessions } from '../lib/storage';
import type { ChatMessage, ChatSession } from '../types/motohub';

interface AssistantPageProps {
  n8nConfigured: boolean | null;
  pendingPrompt?: { id: number; text: string } | null;
  onConsumePendingPrompt?: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as
    | (new () => SpeechRecognitionInstance)
    | null;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code block omitted ')
    .replace(/\|/g, ', ')
    .replace(/[#*_`>~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function createEmptySession(): ChatSession {
  const now = Date.now();
  return {
    id: generateSessionId('meesam'),
    title: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function AssistantPage({
  n8nConfigured,
  pendingPrompt,
  onConsumePendingPrompt,
}: AssistantPageProps) {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const stored = loadChatSessions();
    return stored.length > 0 ? stored : [createEmptySession()];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const stored = loadChatSessions();
    return stored.length > 0 ? stored[0].id : '';
  });
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<'en' | 'ur-rom'>('en');
  const [isSending, setIsSending] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);

  // Voice input state
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // TTS state
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  // Request cancellation
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPromptIdRef = useRef<number | null>(null);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0];

  useEffect(() => {
    if (!activeSessionId && sessions[0]) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  useEffect(() => {
    saveChatSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, isSending]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const submitMessage = async (textToSend: string, targetSessionId?: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;

    const currentSessionId = targetSessionId || activeSession?.id;
    if (!currentSessionId) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
      languageHint: language,
    };

    setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== currentSessionId) return session;
        const isFirstUserMsg = !session.messages.some((m) => m.role === 'user');
        return {
          ...session,
          title: isFirstUserMsg
            ? trimmed.slice(0, 42) + (trimmed.length > 42 ? '…' : '')
            : session.title,
          updatedAt: Date.now(),
          messages: [...session.messages, userMsg],
        };
      }),
    );

    setInput('');
    setIsSending(true);
    setVoiceNotice(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await sendChatMessage(trimmed, currentSessionId, controller.signal);
      const replyMsg: ChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: result.output,
        timestamp: Date.now(),
      };
      setSessions((prev) =>
        prev.map((session) =>
          session.id === currentSessionId
            ? {
                ...session,
                updatedAt: Date.now(),
                messages: [...session.messages, replyMsg],
              }
            : session,
        ),
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ABORTED') {
        return;
      }
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'error',
        content:
          err instanceof Error
            ? err.message
            : 'Unable to reach Chat with Meesam right now. Please try again.',
        timestamp: Date.now(),
      };
      setSessions((prev) =>
        prev.map((session) =>
          session.id === currentSessionId
            ? {
                ...session,
                updatedAt: Date.now(),
                messages: [...session.messages, errMsg],
              }
            : session,
        ),
      );
    } finally {
      setIsSending(false);
      abortControllerRef.current = null;
    }
  };

  // Consume deep-linked prompt from other pages (e.g. "Ask Meesam" on a bike card)
  useEffect(() => {
    if (
      pendingPrompt &&
      pendingPrompt.id !== lastConsumedPromptIdRef.current &&
      activeSession?.id
    ) {
      lastConsumedPromptIdRef.current = pendingPrompt.id;
      const fresh = createEmptySession();
      setSessions((prev) => [fresh, ...prev]);
      setActiveSessionId(fresh.id);
      onConsumePendingPrompt?.();
      void submitMessage(pendingPrompt.text, fresh.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, activeSession?.id]);

  const handleNewChat = () => {
    if (isSending) return;
    stopSpeaking();
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setShowHistoryDrawer(false);
    setInput('');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleToggleVoiceInput = () => {
    setVoiceNotice(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceNotice('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = language === 'ur-rom' ? 'ur-PK' : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setVoiceNotice('Microphone permission was denied. Allow microphone access to use voice input.');
        } else {
          setVoiceNotice('Voice capture stopped before completing. Please try again.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceNotice('Unable to start microphone input right now.');
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  };

  const handleToggleSpeak = (msg: ChatMessage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceNotice('Text-to-speech is not supported in this browser.');
      return;
    }

    if (speakingMessageId === msg.id) {
      stopSpeaking();
      return;
    }

    window.speechSynthesis.cancel();
    const cleaned = stripMarkdownForSpeech(msg.content);
    if (!cleaned) return;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.lang = language === 'ur-rom' ? 'en-PK' : 'en-US';
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);

    setSpeakingMessageId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitMessage(input);
  };

  const renderHistoryList = () => (
    <div className="flex flex-col h-full bg-[#101014] border-r border-zinc-800/80">
      <div className="p-3 border-b border-zinc-800/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleNewChat}
          disabled={isSending}
          className="flex-1 inline-flex items-center justify-center gap-2 h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Chat
        </button>
        <button
          type="button"
          onClick={() => setShowHistoryDrawer(false)}
          aria-label="Close chat history"
          className="md:hidden p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <div className="px-2 py-1 text-[11px] font-medium text-zinc-500">
          Conversations ({sessions.length})
        </div>
        {sessions.map((session) => {
          const isCurrent = session.id === activeSession?.id;
          return (
            <div
              key={session.id}
              className={`group flex items-center gap-1 rounded-lg transition-colors ${
                isCurrent ? 'bg-zinc-800/85 text-white' : 'text-zinc-400 hover:bg-zinc-800/45 hover:text-zinc-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveSessionId(session.id);
                  setShowHistoryDrawer(false);
                }}
                className="flex-1 min-w-0 px-2.5 py-2 text-left"
              >
                <div className="text-xs font-medium truncate">{session.title}</div>
                <div className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                  {session.messages.length} msgs
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSession(session.id)}
                title="Delete conversation"
                aria-label={`Delete conversation ${session.title}`}
                className="p-1.5 mr-1 rounded text-zinc-500 hover:text-red-400 opacity-70 group-hover:opacity-100 transition-opacity"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-zinc-800/80 text-[11px] text-zinc-500 leading-snug">
        Chat history is saved locally in your browser. Live replies come from your connected n8n workflow.
      </div>
    </div>
  );

  return (
    <div className="h-[calc(100vh-148px)] min-h-[560px] rounded-xl border border-zinc-800 bg-[#121216] overflow-hidden flex relative">
      {/* Desktop History Panel */}
      <div className="hidden md:block w-[240px] shrink-0 h-full">{renderHistoryList()}</div>

      {/* Mobile History Drawer */}
      {showHistoryDrawer && (
        <div className="md:hidden absolute inset-0 z-30 flex">
          <div className="w-[260px] max-w-[85%] h-full shadow-2xl">{renderHistoryList()}</div>
          <div
            className="flex-1 bg-black/70"
            onClick={() => setShowHistoryDrawer(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Active Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Chat Top Header */}
        <div className="h-14 px-4 border-b border-zinc-800/80 flex items-center justify-between gap-3 shrink-0 bg-[#141418]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(true)}
              aria-label="Open chat history"
              className="md:hidden p-2 rounded-lg text-zinc-300 hover:bg-zinc-800"
            >
              <History className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold text-white truncate">
                Chat with Meesam
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">
                English &amp; Roman Urdu · Inventory, Bookings &amp; Policy RAG
              </p>
            </div>
          </div>

          <div
            className="flex items-center gap-1 p-1 rounded-lg bg-[#0c0c0f] border border-zinc-800 shrink-0"
            role="group"
            aria-label="Assistant language preference"
          >
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                language === 'en' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ur-rom')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                language === 'ur-rom'
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Roman Urdu
            </button>
          </div>
        </div>

        {/* Backend Configuration Notice */}
        {n8nConfigured === false && (
          <div className="px-4 py-2.5 bg-amber-950/35 border-b border-amber-700/40 flex items-start gap-2.5 text-xs text-amber-200 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              The n8n webhook is not configured on the server yet. Set{' '}
              <code className="font-mono text-amber-100">N8N_WEBHOOK_URL</code> and{' '}
              <code className="font-mono text-amber-100">N8N_WEBHOOK_KEY</code> in server secrets
              for live replies.
            </span>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-5">
          {(!activeSession || activeSession.messages.length === 0) ? (
            <div className="max-w-2xl mx-auto py-8 space-y-7">
              <div className="space-y-2 text-center">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                  Chat with Meesam
                </h2>
                <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                  {language === 'ur-rom'
                    ? 'Assalam-o-Alaikum! Live bike prices, specs comparison, policies, aur booking requests ke bare mein poochein.'
                    : 'Ask about live motorcycle availability, pricing tables, comparisons, showroom policies, booking requests, or tracking.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_CHAT_QUESTIONS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void submitMessage(item.prompt)}
                    disabled={isSending}
                    className="p-3.5 rounded-xl bg-[#16161b] border border-zinc-800 hover:border-red-500/40 text-left transition-colors"
                  >
                    <div className="text-xs font-medium text-red-400">{item.label}</div>
                    <div className="text-xs text-zinc-300 mt-1 leading-relaxed line-clamp-2">
                      {item.prompt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {activeSession.messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm px-4 py-3 bg-red-600 text-white text-[14.5px] leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'error') {
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[90%] rounded-xl px-4 py-3 bg-red-950/35 border border-red-800/60 text-red-200 text-sm flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <div className="leading-relaxed">{msg.content}</div>
                      </div>
                    </div>
                  );
                }

                const isSpeaking = speakingMessageId === msg.id;
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[95%] w-full rounded-xl px-4 py-3.5 bg-[#18181d] border border-zinc-800/90 space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/70">
                        <span className="text-xs font-medium text-zinc-400">Meesam Assistant</span>
                        <button
                          type="button"
                          onClick={() => handleToggleSpeak(msg)}
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
                          aria-label={isSpeaking ? 'Stop reading aloud' : 'Read message aloud'}
                        >
                          {isSpeaking ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-red-400" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" />
                              Listen
                            </>
                          )}
                        </button>
                      </div>
                      <MarkdownRenderer content={msg.content} />
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex justify-start">
                  <div className="rounded-xl px-4 py-3 bg-[#18181d] border border-zinc-800 flex items-center gap-3 text-sm text-zinc-300">
                    <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
                    <span>Waiting for showroom backend response...</span>
                    <button
                      type="button"
                      onClick={() => abortControllerRef.current?.abort()}
                      className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white ml-2"
                    >
                      <Square className="w-3 h-3" />
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="p-3.5 sm:p-4 border-t border-zinc-800/80 bg-[#141418] shrink-0">
          {voiceNotice && (
            <p className="text-xs text-amber-300 mb-2 max-w-3xl mx-auto">{voiceNotice}</p>
          )}
          <form onSubmit={handleFormSubmit} className="max-w-3xl mx-auto flex items-end gap-2">
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              disabled={isSending}
              title={isListening ? 'Stop voice input' : 'Start voice input'}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              className={`h-11 w-11 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                isListening
                  ? 'bg-red-600/20 border-red-500 text-red-400'
                  : 'bg-[#0c0c0f] border-zinc-700/80 text-zinc-300 hover:text-white hover:border-zinc-500'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitMessage(input);
                }
              }}
              placeholder={
                language === 'ur-rom'
                  ? 'Bike price, specs, policy ya booking ke bare mein likhein...'
                  : 'Ask Chat with Meesam about bikes, prices, policies, or bookings...'
              }
              aria-label="Message Chat with Meesam"
              className="flex-1 min-h-[44px] max-h-32 py-2.5 px-3.5 rounded-lg bg-[#0c0c0f] border border-zinc-700/80 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none resize-none"
            />

            <button
              type="submit"
              disabled={isSending || !input.trim()}
              aria-label="Send message"
              className="h-11 px-4 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
