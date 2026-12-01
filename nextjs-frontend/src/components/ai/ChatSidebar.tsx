'use client';

import { useState } from 'react';
import { m } from 'framer-motion';
import {
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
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

function conversationDate(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  if (sameDay) return 'امروز';
  return date.toLocaleDateString('fa-IR', { day: 'numeric', month: 'short' });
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
}: ContentProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const commitRename = (id: string) => {
    const title = draft.trim();
    if (title) onRename(id, title);
    setEditingId(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2 px-1">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-foreground">گفتگوها</p>
          <p className="text-[10px] text-muted-foreground">تاریخچه جستجوها</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن منو"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-2 lg:hidden"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {showCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="بستن سایدبار"
            className="hidden h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground lg:flex"
          >
            <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onNew}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-xs font-semibold text-primary-foreground shadow-md transition-transform hover:scale-[1.02] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        گفتگوی جدید
      </button>

      <div className="min-h-0 flex-1">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[10px] text-muted-foreground">همه گفتگوها</span>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {toPersianNumber(conversations.length)}
          </span>
        </div>
        <div className="ai-scroll max-h-full space-y-1 overflow-y-auto pl-1">
          {conversations.map((conversation) => {
            const active = conversation.id === activeId;
            const editing = editingId === conversation.id;
            return (
              <div
                key={conversation.id}
                className={cn(
                  'group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors',
                  active
                    ? 'border-amber/30 bg-amber/10'
                    : 'border-transparent hover:bg-surface-2/60',
                )}
              >
                <MessageSquare
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    active ? 'text-amber' : 'text-muted-foreground/70',
                  )}
                  aria-hidden="true"
                />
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
                    className="min-w-0 flex-1 rounded-md bg-surface-2/80 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-amber"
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
                        'block truncate text-[11px]',
                        active ? 'font-medium text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {conversation.title}
                    </span>
                    <span className="mt-0.5 block text-[9px] text-muted-foreground/70">
                      {conversationDate(conversation.updatedAt)}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(conversation.id);
                    setDraft(conversation.title);
                  }}
                  aria-label="تغییر نام گفتگو"
                  className="shrink-0 rounded-md p-1 text-muted-foreground/60 opacity-0 transition-opacity hover:bg-surface-3 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber group-hover:opacity-100"
                >
                  <PenLine className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conversation.id)}
                  aria-label="حذف گفتگو"
                  className="shrink-0 rounded-md p-1 text-muted-foreground/60 opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <p className="border-t border-border-subtle px-1 pt-2 text-[9px] leading-relaxed text-muted-foreground/60">
        پاسخها از دادههای واقعی بازارگاه خوانده میشوند.
      </p>
    </div>
  );
}

export function ChatSidebar(props: ChatSidebarProps) {
  const { open, onClose, reducedMotion, collapsed, onCollapsedChange, dimmed = false } = props;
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
          'fixed inset-y-0 left-0 z-40 hidden shrink-0 overflow-hidden rounded-r-3xl border-y border-r border-border-subtle bg-background/95 shadow-xl backdrop-blur-xl transition-all duration-500 lg:block',
          collapsed ? 'p-2' : 'p-3.5',
          dimmed && 'pointer-events-none blur-[3px] opacity-25',
        )}
      >
        {collapsed ? (
          <m.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedMotion ? 0 : DUR.base }}
            className="flex h-full flex-col items-center gap-2"
          >
            <button
              type="button"
              onClick={expand}
              aria-label="باز کردن سایدبار"
              title="باز کردن سایدبار"
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border-subtle bg-surface-2/60 text-foreground transition-colors hover:border-amber/40 hover:text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={props.onNew}
              aria-label="گفتگوی جدید"
              title="گفتگوی جدید"
              className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="mt-1 flex flex-col items-center gap-1.5">
              {props.conversations.slice(0, 5).map((conversation) => (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => props.onSelect(conversation.id)}
                  title={conversation.title}
                  aria-label={conversation.title}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-xl border text-[10px] transition-colors',
                    conversation.id === props.activeId
                      ? 'border-amber/40 bg-amber/10 text-amber'
                      : 'border-transparent bg-surface-2/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ))}
            </div>
          </m.div>
        ) : (
          <SidebarContent {...contentProps} />
        )}
      </m.aside>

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
          className="absolute inset-0 bg-overlay backdrop-blur-sm"
        />
        <m.div
          dir="rtl"
          initial={reducedMotion ? false : { x: '-100%' }}
          animate={{ x: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
          className="absolute inset-y-0 left-0 w-[86vw] max-w-[320px] overflow-y-auto border-l border-border bg-background p-4 shadow-2xl"
        >
          <SidebarContent {...contentProps} showCollapse={false} />
        </m.div>
      </div>
    </>
  );
}

export default ChatSidebar;
