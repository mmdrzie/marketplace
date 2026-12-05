'use client';

import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { m } from 'framer-motion';
import {
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DUR, EASE } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
}

const subscribeToClient = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function useIsClient(): boolean {
  return useSyncExternalStore(subscribeToClient, getClientSnapshot, getServerSnapshot);
}

type ConversationGroup = 'today' | 'yesterday' | 'earlier';

const CONVERSATION_GROUPS: { key: ConversationGroup; label: string }[] = [
  { key: 'today', label: 'امروز' },
  { key: 'yesterday', label: 'دیروز' },
  { key: 'earlier', label: 'پیش‌تر' },
];

function startOfDay(date: Date): number {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy.getTime();
}

function conversationGroup(timestamp: number): ConversationGroup {
  const today = new Date();
  const todayStart = startOfDay(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStart = startOfDay(yesterday);
  const dayStart = startOfDay(new Date(timestamp));
  if (dayStart === todayStart) return 'today';
  if (dayStart === yesterdayStart) return 'yesterday';
  return 'earlier';
}

function conversationTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function conversationDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('fa-IR', {
    day: 'numeric',
    month: 'short',
  });
}

function SidebarDecor() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border to-transparent" />
    </div>
  );
}

export interface ChatSidebarProps {
  conversations: ChatSummary[];
  activeId: string;
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  dimmed?: boolean;
  busy: boolean;
  reducedMotion: boolean;
}

interface ContentProps {
  conversations: ChatSummary[];
  activeId: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onCollapse: () => void;
  showCollapse: boolean;
  busy: boolean;
  reducedMotion: boolean;
}

function SidebarContent({
  conversations,
  activeId,
  onClose,
  onSelect,
  onNew,
  onDelete,
  onRename,
  onCollapse,
  showCollapse,
  busy,
}: ContentProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const commitRename = (id: string) => {
    const title = draft.trim();
    if (title) onRename(id, title);
    setEditingId(null);
  };

  const grouped = CONVERSATION_GROUPS.map((group) => ({
    ...group,
    items: conversations.filter(
      (conversation) => conversationGroup(conversation.updatedAt) === group.key,
    ),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-start gap-2.5 px-1">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber/25 bg-gradient-to-br from-amber/20 via-amber/5 to-transparent text-amber shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span className="absolute -left-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber shadow-[0_0_10px_rgba(240,179,95,0.9)]" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="truncate text-sm font-semibold tracking-tight text-foreground">
            دستیار بازار
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                busy
                  ? 'animate-pulse bg-amber shadow-[0_0_8px_rgba(240,179,95,0.7)]'
                  : 'bg-success shadow-[0_0_8px_rgba(52,211,153,0.5)]',
              )}
            />
            {busy ? 'در حال پاسخگویی…' : 'تاریخچه گفتگوها'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن منو"
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface-2/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber lg:hidden"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {showCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="بستن سایدبار"
            title="بستن سایدبار"
            className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface-2/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber lg:flex"
          >
            <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onNew}
        className="group relative flex w-full items-center gap-2.5 overflow-hidden rounded-2xl bg-amber-bright px-3 py-3 text-brand-panel shadow-[0_12px_30px_-14px_rgba(240,179,95,0.65)] transition-all hover:brightness-105 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-panel/10">
          <Plus className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="flex-1 text-right text-xs font-bold">گفتگوی جدید</span>
        <Sparkles
          className="h-3.5 w-3.5 opacity-60 transition-transform group-hover:rotate-12"
          aria-hidden="true"
        />
      </button>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-[10px] font-medium text-muted-foreground/70">
            گفتگوهای شما
          </span>
          <span className="rounded-full border border-border-subtle bg-surface-2/40 px-2 py-0.5 text-[9px] tabular-nums text-muted-foreground">
            {toPersianNumber(conversations.length)}
          </span>
        </div>

        <div className="ai-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pl-1 pr-0.5">
          {grouped.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface-2/40 px-4 py-5 text-center">
              <Sparkles className="mx-auto h-4 w-4 text-amber/70" aria-hidden="true" />
              <p className="mt-2 text-[11px] font-medium text-muted-foreground">
                هنوز گفتگویی ندارید
              </p>
              <p className="mt-1 text-[9px] leading-relaxed text-muted-foreground/60">
                اولین پرسش خود را از دستیار بپرسید.
              </p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.key} className="mt-2 first:mt-0">
                <div className="mb-1.5 flex items-center gap-2 px-1">
                  <span className="text-[9px] font-medium tracking-[0.16em] text-muted-foreground/60">
                    {section.label}
                  </span>
                  <span className="h-px flex-1 bg-surface-2/70" />
                  <span className="text-[9px] tabular-nums text-muted-foreground/50">
                    {toPersianNumber(section.items.length)}
                  </span>
                </div>
                <div className="space-y-1">
                  {section.items.map((conversation) => {
                    const active = conversation.id === activeId;
                    const editing = editingId === conversation.id;
                    const meta =
                      section.key === 'earlier'
                        ? conversationDate(conversation.updatedAt)
                        : conversationTime(conversation.updatedAt);
                    return (
                      <div
                        key={conversation.id}
                        className={cn(
                          'group relative flex items-center gap-2 rounded-2xl border px-2 py-2 transition-all',
                          active
                            ? 'border-amber/25 bg-amber/10 shadow-[0_8px_24px_-18px_rgba(240,179,95,0.8)]'
                            : 'border-transparent hover:border-border-subtle hover:bg-surface-2/40',
                        )}
                      >
                        {active ? (
                          <span
                            className="absolute right-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-full bg-amber"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border transition-colors',
                            active
                              ? 'border-amber/30 bg-amber/15 text-amber'
                              : 'border-border-subtle bg-surface-2/40 text-muted-foreground',
                          )}
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        {editing ? (
                          <input
                            autoFocus
                            dir="rtl"
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            onBlur={() => commitRename(conversation.id)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') commitRename(conversation.id);
                              if (event.key === 'Escape') setEditingId(null);
                            }}
                            aria-label="نام گفتگو"
                            className="min-w-0 flex-1 rounded-lg border border-amber/30 bg-surface-2/70 px-2 py-1 text-[11px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-amber"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelect(conversation.id)}
                            onDoubleClick={() => {
                              setEditingId(conversation.id);
                              setDraft(conversation.title);
                            }}
                            className="min-w-0 flex-1 text-right"
                          >
                            <span
                              className={cn(
                                'block truncate text-[11px] transition-colors',
                                active
                                  ? 'font-semibold text-foreground'
                                  : 'font-medium text-muted-foreground group-hover:text-foreground',
                              )}
                            >
                              {conversation.title}
                            </span>
                            <span className="mt-0.5 block text-[9px] tabular-nums text-muted-foreground/60">
                              {meta}
                            </span>
                          </button>
                        )}
                        <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(conversation.id);
                              setDraft(conversation.title);
                            }}
                            aria-label="تغییر نام گفتگو"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground/60 transition-colors hover:bg-surface-2/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber"
                          >
                            <PenLine className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(conversation.id)}
                            aria-label="حذف گفتگو"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground/60 transition-colors hover:bg-destructive/15 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-2/40 p-3">
        <div className="pointer-events-none absolute -left-10 -top-10 h-24 w-24 rounded-full bg-amber/10 blur-2xl" />
        <div className="relative flex items-start gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber/20 bg-amber/10 text-amber">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-foreground">
              دستیار هوشمند بازار
            </p>
            <p className="mt-1 text-[9px] leading-relaxed text-muted-foreground/70">
              پاسخ‌ها از داده‌های واقعی بازارگاه خوانده می‌شوند.
            </p>
          </div>
        </div>
        <div className="relative mt-2.5 flex items-center gap-1.5 border-t border-border-subtle pt-2 text-[9px] text-muted-foreground/70">
          <span className="h-1.5 w-1.5 rounded-full bg-success shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
          متصل به داده بازارگاه
        </div>
      </div>
    </div>
  );
}

export function ChatSidebar(props: ChatSidebarProps) {
  const { open, onClose, reducedMotion, collapsed, onCollapsedChange, dimmed = false } = props;
  const isClient = useIsClient();
  const expand = () => onCollapsedChange(false);
  const collapse = () => onCollapsedChange(true);

  const contentProps: ContentProps = {
    conversations: props.conversations,
    activeId: props.activeId,
    onClose,
    onSelect: props.onSelect,
    onNew: props.onNew,
    onDelete: props.onDelete,
    onRename: props.onRename,
    onCollapse: collapse,
    showCollapse: true,
    busy: props.busy,
    reducedMotion,
  };

  return (
    <>
      <m.aside
        dir="rtl"
        initial={false}
        animate={{ width: collapsed ? 60 : 286, opacity: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden shrink-0 overflow-hidden rounded-r-3xl border border-border-subtle bg-transparent text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_-30px_rgba(0,0,0,0.6)] transition-all duration-500 lg:block',
          collapsed ? 'p-2' : 'p-3.5',
          dimmed && 'pointer-events-none blur-[3px] opacity-25',
        )}
      >
        <SidebarDecor />
        {collapsed ? (
          <m.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedMotion ? 0 : DUR.base }}
            className="relative z-10 flex h-full flex-col items-center gap-2.5"
          >
            <button
              type="button"
              onClick={expand}
              aria-label="باز کردن سایدبار"
              title="باز کردن سایدبار"
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border-subtle bg-surface-2/40 text-muted-foreground transition-colors hover:border-amber/40 hover:text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={props.onNew}
              aria-label="گفتگوی جدید"
              title="گفتگوی جدید"
              className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-bright text-brand-panel shadow-[0_10px_26px_-12px_rgba(240,179,95,0.7)] transition-all hover:brightness-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="my-1 h-px w-6 bg-surface-2/70" />
            <div className="flex flex-col items-center gap-1.5">
              {props.conversations.slice(0, 5).map((conversation) => {
                const active = conversation.id === props.activeId;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => props.onSelect(conversation.id)}
                    title={conversation.title}
                    aria-label={conversation.title}
                    className={cn(
                      'relative flex h-9 w-9 items-center justify-center rounded-xl border transition-all',
                      active
                        ? 'border-amber/35 bg-amber/15 text-amber shadow-[0_0_18px_-8px_rgba(240,179,95,0.8)]'
                        : 'border-transparent text-muted-foreground/70 hover:border-border-subtle hover:bg-surface-2/40 hover:text-foreground',
                    )}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    {active ? (
                      <span className="absolute -right-1 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-amber" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="mt-auto flex flex-col items-center gap-1 pb-1">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  props.busy
                    ? 'animate-pulse bg-amber shadow-[0_0_8px_rgba(240,179,95,0.7)]'
                    : 'bg-success shadow-[0_0_8px_rgba(52,211,153,0.5)]',
                )}
              />
              <span className="text-[8px] text-muted-foreground/60">
                {toPersianNumber(props.conversations.length)}
              </span>
            </div>
          </m.div>
        ) : (
          <SidebarContent {...contentProps} />
        )}
      </m.aside>

      {isClient
        ? createPortal(
            <div
              hidden={!open}
              inert={!open}
              aria-hidden={!open}
              className="fixed inset-0 z-[75] lg:hidden"
            >
              <button
                type="button"
                aria-label="بستن منو"
                onClick={onClose}
                className="absolute inset-0 bg-overlay backdrop-blur-md"
              />
              <m.div
                dir="rtl"
                initial={reducedMotion ? false : { x: '-100%' }}
                animate={{ x: 0 }}
                transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
                className="absolute inset-y-0 left-0 w-[88vw] max-w-[330px] overflow-hidden rounded-r-3xl border border-border-subtle bg-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_-30px_rgba(0,0,0,0.6)]"
              >
                <SidebarDecor />
                <div className="relative z-10 h-full min-h-0">
                  <SidebarContent {...contentProps} showCollapse={false} />
                </div>
              </m.div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export default ChatSidebar;
