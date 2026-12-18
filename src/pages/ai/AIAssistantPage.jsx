import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Loader2, MessageSquarePlus, Send, Sparkles, Trash2 } from 'lucide-react';
import { Button, Card, useToast } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';

const SUGGESTED_QUESTIONS = [
  'What were my total sales this month?',
  'Which products sell the most?',
  'Which products have low stock?',
  'What are my top-performing categories?',
  'How much did I spend on expenses this month?',
  'Which products should I consider restocking?',
  'Compare this month with last month.',
  'Summarize my business performance.',
];

export default function AIAssistantPage() {
  const { organization, currentStore, subscription } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeConvId, setActiveConvId] = useState(null);
  const [question, setQuestion] = useState('');

  const { data: conversations = [] } = useQuery({
    queryKey: ['ai-conversations', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('ai_conversations')
        .select('*')
        .eq('organization_id', organization.id)
        .order('updated_at', { ascending: false });
      return data || [];
    },
  });

  const { data: messages = [], isLoading: msgsLoading } = useQuery({
    queryKey: ['ai-messages', activeConvId],
    enabled: Boolean(activeConvId),
    queryFn: async () => {
      const { data } = await supabase
        .from('ai_messages')
        .select('*')
        .eq('conversation_id', activeConvId)
        .order('created_at', { ascending: true });
      return data || [];
    },
  });

  const askMutation = useMutation({
    mutationFn: async (promptText) => {
      const { data, error } = await supabase.functions.invoke('ai-assistant', {
        body: {
          organizationId: organization.id,
          storeId: currentStore?.id || null,
          conversationId: activeConvId,
          question: promptText,
        },
      });
      if (error) throw new Error(error.message || 'Failed to reach ShopAI Assistant');
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (res) => {
      setQuestion('');
      if (res.conversationId && !activeConvId) {
        setActiveConvId(res.conversationId);
      }
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['ai-messages', res.conversationId || activeConvId] });
    },
    onError: (err) => toast.error('AI Assistant error', err.message),
  });

  const clearConversationMutation = useMutation({
    mutationFn: async () => {
      if (!activeConvId) return;
      const { error } = await supabase.from('ai_conversations').delete().eq('id', activeConvId);
      if (error) throw error;
    },
    onSuccess: () => {
      setActiveConvId(null);
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
      toast.info('Chat cleared');
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!question.trim() || askMutation.isPending) return;
    askMutation.mutate(question.trim());
  };

  const maxQueries = subscription?.plan?.max_ai_queries_monthly ?? 10;
  const usedQueries = subscription?.ai_queries_used ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">ShopAI Business Assistant</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Read-only AI analytics grounded strictly in your real store database • {usedQueries}/{maxQueries} queries used
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={MessageSquarePlus}
            onClick={() => setActiveConvId(null)}
          >
            New Chat
          </Button>
          {activeConvId && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              onClick={() => clearConversationMutation.mutate()}
            >
              Clear Chat
            </Button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Conversation History Sidebar */}
        <Card className="lg:col-span-3 p-3">
          <p className="text-xs font-semibold text-[#64748B] uppercase tracking-wider px-2 mb-2">
            History
          </p>
          {conversations.length === 0 ? (
            <p className="text-xs text-[#64748B] px-2 py-4">No past conversations yet.</p>
          ) : (
            <div className="space-y-1 max-h-[420px] overflow-y-auto">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium truncate cursor-pointer ${
                    activeConvId === conv.id
                      ? 'bg-[#EFF6FF] text-[#2563EB]'
                      : 'text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {conv.title}
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Chat Area */}
        <Card className="lg:col-span-9 p-0 flex flex-col min-h-[540px]">
          <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[460px]">
            {!activeConvId && messages.length === 0 ? (
              <div className="py-6">
                <div className="flex items-center gap-2.5 mb-3">
                  <div className="h-9 w-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">Ask anything about your business</h2>
                    <p className="text-xs text-[#64748B]">
                      All answers use your live organization sales, inventory, and expenses via a secure Edge Function.
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid sm:grid-cols-2 gap-2.5">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => askMutation.mutate(q)}
                      disabled={askMutation.isPending}
                      className="text-left p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] text-xs font-medium text-[#0F172A] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : msgsLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading conversation...
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-[12px] px-4 py-3 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]'
                    }`}
                  >
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2563EB] mb-1">
                        <Bot className="h-3.5 w-3.5" /> ShopAI Assistant
                      </div>
                    )}
                    {m.content}
                  </div>
                </div>
              ))
            )}

            {askMutation.isPending && (
              <div className="flex justify-start">
                <div className="rounded-[12px] px-4 py-3 bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#64748B] flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                  Analyzing your verified business records...
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about sales, low stock, expenses, or top products..."
              className="flex-1 h-10 px-3.5 rounded-[10px] border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
            <Button type="submit" icon={Send} loading={askMutation.isPending} disabled={!question.trim()}>
              Ask
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
