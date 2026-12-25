import React, { createContext, useContext, useEffect, useRef } from 'react';
import { ScrollView } from 'react-native';
import type { ScrollViewProps } from 'react-native';

type DragScrollControls = { begin: (pageY: number, onOffset: (offset: number) => void) => void; move: (pageY: number) => void; end: () => void };
const Context = createContext<DragScrollControls | null>(null);

export function DragScroll({ children, ...props }: ScrollViewProps) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const bounds = useRef({ top: 0, height: 0, content: 0, offset: 0 });
  const session = useRef<{ pageY: number; initialOffset: number; onOffset: (offset: number) => void } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const end = () => { session.current = null; if (timer.current !== null) clearInterval(timer.current); timer.current = null; };
  useEffect(() => () => { if (timer.current !== null) clearInterval(timer.current); }, []);
  const controls: DragScrollControls = {
    begin: (pageY, onOffset) => {
      end();
      session.current = { pageY, onOffset, initialOffset: bounds.current.offset };
      scroll.current?.measureInWindow((_, y, __, height) => { bounds.current.top = y; bounds.current.height = height; });
      timer.current = setInterval(() => {
        const active = session.current; if (!active) return;
        const b = bounds.current;
        const relativeY = active.pageY - b.top;
        const speed = relativeY < 64 ? -10 : relativeY > b.height - 64 ? 10 : 0;
        const next = Math.max(0, Math.min(Math.max(0, b.content - b.height), b.offset + speed));
        if (next !== b.offset) {
          b.offset = next; scroll.current?.scrollTo({ y: next, animated: false });
          active.onOffset(next - active.initialOffset);
        }
      }, 16);
    },
    move: pageY => { if (session.current) session.current.pageY = pageY; },
    end,
  };
  return <Context.Provider value={controls}><ScrollView {...props} ref={scroll} scrollEventThrottle={16} onLayout={event => { bounds.current.height = event.nativeEvent.layout.height; props.onLayout?.(event); }} onContentSizeChange={(width, height) => { bounds.current.content = height; props.onContentSizeChange?.(width, height); }} onScroll={event => { bounds.current.offset = event.nativeEvent.contentOffset.y; props.onScroll?.(event); }}>{children}</ScrollView></Context.Provider>;
}
export function useDragScroll() { return useContext(Context); }
