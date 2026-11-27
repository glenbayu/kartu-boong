import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Send } from 'lucide-react';
import type { ChatMessage } from '@shared/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  meId: string | null;
  onSendChat: (text: string) => Promise<boolean>;
  listClassName?: string;
  compact?: boolean;
}

const QUICK_CHATS = ['Halo!', 'Mantap!', 'Waduh!', 'Hoki nih!', 'GG!'] as const;

function formatClock(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ChatPanel({
  messages,
  meId,
  onSendChat,
  listClassName = 'h-[210px]',
  compact = false,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  const sendText = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || sending) return;
    setSending(true);
    const ok = await onSendChat(trimmed);
    setSending(false);
    if (ok) {
      setDraft('');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendText(draft);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Scrollable Message List */}
      <div
        ref={listRef}
        className={`custom-scrollbar flex flex-col gap-1.5 overflow-y-auto rounded-xl border border-[#d7c9af] bg-[#fffdf7] p-2.5 ${listClassName}`}
      >
        {messages.length === 0 ? (
          <div className="my-auto py-4 text-center">
            <p className="text-xs font-semibold text-[#7a6c56]">
              Belum ada obrolan di meja.
            </p>
            <p className="mt-0.5 text-[11px] text-[#9b8d76]">
              Sapa pemain lain atau pakai pesan cepat di bawah!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === meId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1 px-1 text-[10px] text-[#7c6e58]">
                  {!isMine && msg.isBot && (
                    <Bot className="h-2.5 w-2.5 text-[#7c6e58]" />
                  )}
                  <span className="font-bold text-[#4a3e2d]">
                    {isMine ? 'Kamu' : msg.senderName}
                  </span>
                  <span className="opacity-70">{formatClock(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-xl px-2.5 py-1.5 text-xs leading-snug break-words ${
                    isMine
                      ? 'rounded-tr-xs bg-[#1f533b] text-[#faf5ea]'
                      : msg.isBot
                        ? 'rounded-tl-xs border border-[#decba0] bg-[#fbf3de] text-[#3f3116]'
                        : 'rounded-tl-xs border border-[#ded1b9] bg-[#f3ead6] text-[#1f1a14]'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Chat Chips */}
      <div className="flex flex-wrap gap-1">
        {QUICK_CHATS.map((phrase) => (
          <button
            key={phrase}
            type="button"
            disabled={sending}
            onClick={() => void sendText(phrase)}
            className="cursor-pointer rounded-md border border-[#d2c3a7] bg-[#faf4e6] px-2 py-0.5 text-[10px] font-bold text-[#4f4230] transition hover:border-[#1f533b] hover:bg-white hover:text-[#1f533b] disabled:opacity-45"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Chat Input Form */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          maxLength={200}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ketik pesan ke meja..."
          className={`min-w-0 flex-1 rounded-xl border border-[#cbbba0] bg-[#fffdf7] text-[#1f1a14] placeholder-[#9a8c76] outline-none transition focus:border-[#1f533b] ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
          }`}
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="btn-forest inline-flex shrink-0 items-center justify-center rounded-xl px-3 py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45"
          title="Kirim pesan"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
