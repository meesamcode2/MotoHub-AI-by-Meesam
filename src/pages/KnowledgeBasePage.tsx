import { useState } from 'react';
import { AlertCircle, ArrowUpRight, BookOpen, Loader2, Search } from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { POLICY_TOPICS } from '../data/motorcycles';
import { generateSessionId, sendChatMessage } from '../lib/api';

interface KnowledgeBasePageProps {
  n8nConfigured: boolean | null;
}

function extractPolicyCodes(text: string): string[] {
  const matches = text.match(/\b(?:POL|REF|MH-POL|DOC|SEC)-[A-Z0-9-]{2,16}\b/gi) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

export function KnowledgeBasePage({ n8nConfigured }: KnowledgeBasePageProps) {
  const [question, setQuestion] = useState('');
  const [activeTopicTitle, setActiveTopicTitle] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [askedQuestion, setAskedQuestion] = useState<string | null>(null);
  const [sessionId] = useState(() => generateSessionId('kb'));

  const runPolicyQuery = async (queryText: string, topicTitle?: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setError(null);
    setAnswer(null);
    setAskedQuestion(trimmed);
    setActiveTopicTitle(topicTitle || null);

    const ragPrompt = `${trimmed}\n\nPlease answer strictly using the showroom policy knowledge base and include any relevant policy reference code(s).`;

    try {
      const response = await sendChatMessage(ragPrompt, sessionId);
      setAnswer(response.output);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve policy documents from the RAG backend right now.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runPolicyQuery(question);
  };

  const detectedCodes = answer ? extractPolicyCodes(answer) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          Knowledge Base
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Query showroom policies and retrieve official policy reference codes directly from the
          existing n8n RAG backend.
        </p>
      </div>

      {n8nConfigured === false && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-700/40 flex items-start gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            Policy answers and reference codes come live from the n8n RAG webhook. Configure{' '}
            <code className="font-mono">N8N_WEBHOOK_URL</code> and{' '}
            <code className="font-mono">N8N_WEBHOOK_KEY</code> on the server to query documents.
          </div>
        </div>
      )}

      {/* Search Form */}
      <form
        onSubmit={handleSubmit}
        className="p-5 rounded-xl bg-[#141418] border border-zinc-800 space-y-3"
      >
        <label htmlFor="kb-question" className="block text-xs font-medium text-zinc-300">
          Ask about a showroom policy
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="kb-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. What is the test ride cancellation rule and reference code?"
              className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !question.trim()}
            className="h-11 px-5 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <BookOpen className="w-4 h-4" />
            )}
            Search Policy RAG
          </button>
        </div>
      </form>

      {/* Live RAG Response */}
      {(isLoading || error || answer) && (
        <section className="p-5 rounded-xl bg-[#141418] border border-zinc-700/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800">
            <div className="text-sm font-semibold text-white">
              {activeTopicTitle ? activeTopicTitle : 'Policy Lookup Result'}
            </div>
            {detectedCodes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300 font-mono">
                <span className="text-zinc-500 font-sans">Reference Codes:</span>
                {detectedCodes.map((code) => (
                  <span key={code} className="text-red-400">
                    {code}
                  </span>
                ))}
              </div>
            )}
          </div>

          {askedQuestion && (
            <p className="text-xs text-zinc-400">Query: {askedQuestion}</p>
          )}

          {isLoading && (
            <div className="flex items-center gap-2.5 py-4 text-sm text-zinc-300">
              <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
              Retrieving showroom policy from the RAG backend...
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-red-950/35 border border-red-800/60 flex items-start gap-2.5 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {answer && <MarkdownRenderer content={answer} />}
        </section>
      )}

      {/* Quick Policy Topics */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-white">Quick Policy Topics</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {POLICY_TOPICS.map((topic) => (
            <button
              key={topic.id}
              type="button"
              disabled={isLoading}
              onClick={() => {
                setQuestion(topic.sampleQuestion);
                void runPolicyQuery(topic.sampleQuestion, topic.title);
              }}
              className="p-5 rounded-xl bg-[#141418] border border-zinc-800/90 hover:border-red-500/40 text-left transition-colors flex flex-col justify-between gap-4 disabled:opacity-60 group"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-500">{topic.expectedScope}</span>
                  <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400 transition-colors" />
                </div>
                <h3 className="font-display text-base font-semibold text-white">{topic.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{topic.summary}</p>
              </div>
              <span className="text-xs font-medium text-red-400">
                Query reference code
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
